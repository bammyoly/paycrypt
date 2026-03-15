// frontend/src/utils/useFhevm.js
//
// Auto-initialises the FHE instance as soon as wagmi reports a connected
// wallet — no manual connect() call needed. Dashboard (and any other page)
// just calls useFhevm() and encryptAmount() is ready as soon as the user
// connects their wallet via the RainbowKit navbar.

import { useState, useEffect, useCallback } from "react";
import { useAccount, useWalletClient } from "wagmi";
import { BrowserProvider, Contract, parseUnits } from "ethers";
// /web is the correct ESM subpath for Vite — it exports both initSDK and
// createInstance from ./lib/web. initSDK() MUST be awaited before
// createInstance() or the WASM module never boots and throws
// "__wbindgen_malloc undefined / wrong relayer url".
// /bundle reads from window.relayerSDK (CDN/UMD only — broken in Vite).
// /node is the Node.js build — also wrong for browser.
import { initSDK, createInstance } from "@zama-fhe/relayer-sdk/web";

// ── Contract ABIs + addresses ─────────────────────────────────────────────
import {
  cUsdcAbi   as CONFIDENTIAL_USDC_ABI,
  payrollAbi as CONFIDENTIAL_PAYROLL_ABI,
  cUsdcAddress,
  payrollAddress,
  underlyingUsdcAddress,
} from "../contracts/index.js";

const ERC20_ABI = [
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs:  [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "allowance",
    type: "function",
    stateMutability: "view",
    inputs:  [{ name: "owner", type: "address" }, { name: "spender", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "approve",
    type: "function",
    stateMutability: "nonpayable",
    inputs:  [{ name: "spender", type: "address" }, { name: "amount", type: "uint256" }],
    outputs: [{ type: "bool" }],
  },
];

const deployments = {
  confidentialUSDC:    cUsdcAddress,
  confidentialPayroll: payrollAddress,
  underlyingUSDC:      underlyingUsdcAddress,
};

// ── Module-level FHE singleton ────────────────────────────────────────────
// Shared across all useFhevm() callers so the WASM module and relayer
// public key are only fetched once per page load.
let _fhevmInstance = null;
let _initPromise   = null;

// ── Manual Sepolia config using exact addresses from Zama docs ────────────
// SepoliaConfig in @zama-fhe/relayer-sdk@0.4.2 has a stale relayer URL
// baked in that causes "wrong relayer url" / WASM malloc errors on init.
// We pass the config object directly instead, using the current addresses
// from https://docs.zama.org/protocol/solidity-guides/smart-contract/configure/contract_addresses
const ZAMA_SEPOLIA_CONFIG = {
  aclContractAddress:                        "0xf0Ffdc93b7E186bC2f8CB3dAA75D86d1930A433D",
  kmsContractAddress:                        "0xbE0E383937d564D7FF0BC3b46c51f0bF8d5C311A",
  inputVerifierContractAddress:              "0xBBC1fFCdc7C316aAAd72E807D9b0272BE8F84DA0",
  verifyingContractAddressDecryption:        "0x5D8BD78e2ea6bbE41f26dFe9fdaEAa349e077478",
  verifyingContractAddressInputVerification: "0x483b9dE06E4E4C7D35CCf5837A1668487406D955",
  chainId:        11155111,                  // Sepolia (FHEVM host chain)
  gatewayChainId: 10901,                     // Zama gateway chain
  // network: public Sepolia RPC — the SDK needs this to fetch the FHE public
  // key from the relayer. Without it the WASM deserialization fails with
  // "wrong relayer url / cannot read __wbindgen_malloc".
  network:        "https://eth-sepolia.g.alchemy.com/v2/RL0K93iLy4_YN01pONT5H",
  relayerUrl:     "https://relayer.testnet.zama.org",
};

// Track whether initSDK() (WASM boot) has already completed
let _sdkReady = false;

async function getOrCreateInstance() {
  if (_fhevmInstance) return _fhevmInstance;
  if (_initPromise)   return _initPromise;

  _initPromise = (async () => {
    // Step 1: Boot the WASM module — MUST happen before createInstance().
    // Without this, __wbindgen_malloc is undefined and every call fails with
    // "Invalid public key (deserialization failed) / wrong relayer url".
    if (!_sdkReady) {
      await initSDK();
      _sdkReady = true;
    }
    // Step 2: Now safe to fetch the FHE public key and create the instance.
    const inst = await createInstance(ZAMA_SEPOLIA_CONFIG);
    _fhevmInstance = inst;
    _initPromise   = null;
    return inst;
  })().catch((err) => {
    _initPromise = null;
    throw err;
  });

  return _initPromise;
}

// ─────────────────────────────────────────────────────────────────────────
export function useFhevm() {
  // Pull wallet state from wagmi — works with RainbowKit ConnectButton
  // automatically. No manual connect() call is needed anywhere.
  const { address, isConnected, chainId } = useAccount();
  const { data: walletClient }            = useWalletClient();

  const [fhevm,           setFhevm]           = useState(_fhevmInstance);
  const [signer,          setSigner]          = useState(null);
  const [cUsdcContract,   setCUsdcContract]   = useState(null);
  const [payrollContract, setPayrollContract] = useState(null);
  const [usdcContract,    setUsdcContract]    = useState(null);
  const [isInitializing,  setIsInitializing]  = useState(false);
  const [error,           setError]           = useState(null);

  // ── Auto-init effect ──────────────────────────────────────────────────
  // Runs whenever wagmi's wallet state changes (connect, disconnect,
  // account switch, chain switch). No manual trigger required.
  useEffect(() => {
    if (!isConnected || !address || !walletClient) {
      setSigner(null);
      setCUsdcContract(null);
      setPayrollContract(null);
      setUsdcContract(null);
      return;
    }

    let cancelled = false;

    const init = async () => {
      setIsInitializing(true);
      setError(null);
      try {
        // Build an ethers signer from the wagmi walletClient transport
        const ethersProvider = new BrowserProvider(walletClient.transport, {
          chainId: walletClient.chain.id,
          name:    walletClient.chain.name,
        });
        const ethersSigner = await ethersProvider.getSigner();

        // Init (or reuse) the FHE singleton using ZAMA_SEPOLIA_CONFIG
        const instance = await getOrCreateInstance();

        if (cancelled) return;

        setCUsdcContract(new Contract(deployments.confidentialUSDC,    CONFIDENTIAL_USDC_ABI,    ethersSigner));
        setPayrollContract(new Contract(deployments.confidentialPayroll,  CONFIDENTIAL_PAYROLL_ABI, ethersSigner));
        setUsdcContract(new Contract(deployments.underlyingUSDC,       ERC20_ABI,                ethersSigner));
        setFhevm(instance);
        setSigner(ethersSigner);
      } catch (err) {
        if (!cancelled) {
          console.error("useFhevm init error:", err);
          setError(err.message || "FHE initialisation failed");
        }
      } finally {
        if (!cancelled) setIsInitializing(false);
      }
    };

    init();
    return () => { cancelled = true; };
  }, [isConnected, address, walletClient]);

  // ── Core FHE encryption ───────────────────────────────────────────────
  // encryptAmount(contractAddress, amountString) → { handle, inputProof }
  //
  // The handle (externalEuint64) + inputProof (bytes) are what your Solidity
  // functions expect as encrypted inputs. The relayer verifies the ciphertext
  // is bound to this specific (contractAddress, userAddress) pair — passing
  // mock bytes causes FHE.fromExternal() to revert on-chain, which is why
  // gas estimation was blowing up with the old placeholder code.
  const encryptAmount = useCallback(async (contractAddress, amount) => {
    if (!address) throw new Error("No wallet address found — connect your wallet first");

    // If the FHE instance is still initialising (e.g. the user clicked very
    // quickly after connecting) we wait up to 15 seconds for it to become
    // ready rather than throwing immediately.
    let instance = fhevm;
    if (!instance) {
      const TIMEOUT_MS  = 15_000;
      const INTERVAL_MS = 200;
      const start       = Date.now();

      await new Promise((resolve, reject) => {
        const poll = setInterval(() => {
          if (_fhevmInstance) {
            clearInterval(poll);
            instance = _fhevmInstance;
            resolve();
          } else if (Date.now() - start > TIMEOUT_MS) {
            clearInterval(poll);
            reject(new Error("FHE initialisation timed out. Check your network connection and try again."));
          }
        }, INTERVAL_MS);
      });
    }

    const parsed = parseUnits(amount.toString(), 6);
    const input  = instance.createEncryptedInput(contractAddress, address);
    input.add64(BigInt(parsed));

    const enc = await input.encrypt();

    // enc.handles[0] and enc.inputProof are Uint8Array buffers from the SDK.
    // viem's writeContract encodes 'bytes' ABI params via padHex() which calls
    // .replace() on the value — it requires a 0x-prefixed hex string, not a
    // Uint8Array. Convert both here so callers never have to think about it.
    const toHex = (buf) =>
      "0x" + Array.from(buf instanceof Uint8Array ? buf : new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");

    return {
      handle:     toHex(enc.handles[0]),
      inputProof: toHex(enc.inputProof),
    };
  }, [fhevm, address]);

  // ── cUSDC balance decryption via userDecrypt (relayer-sdk v0.4.x API) ──────
  // The old reencrypt() API no longer exists. v0.4.x uses userDecrypt() which
  // takes handleContractPairs + EIP-712 type UserDecryptRequestVerification.
  const decryptMyBalance = useCallback(async () => {
    if (!cUsdcContract || !fhevm || !address || !signer) return null;
    try {
      // Step 1: fetch the encrypted handle from the contract
      const handle = await cUsdcContract.encBalanceOf(address);
      if (!handle || BigInt(handle) === 0n) return "0";

      // The handle from viem is already a 0x-prefixed 32-byte hex string.
      // Normalise to lowercase with no padding issues — just use it directly.
      const handleHex = typeof handle === "string" && handle.startsWith("0x")
        ? handle.toLowerCase()
        : "0x" + BigInt(handle).toString(16).padStart(64, "0");

      // Step 2: generate ephemeral keypair + EIP-712
      const keypair = fhevm.generateKeypair();

      const startTimeStamp    = Math.floor(Date.now() / 1000);
      const durationDays      = 10;
      const contractAddresses = [deployments.confidentialUSDC];

      const eip712 = fhevm.createEIP712(
        keypair.publicKey,
        contractAddresses,
        startTimeStamp,
        durationDays,
      );

      // Step 3: sign with the connected wallet
      const signature = await signer.signTypedData(
        eip712.domain,
        { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
        eip712.message,
      );

      // Step 4: userDecrypt — returns a map of handle → plaintext bigint.
      // The SDK may return the key in different casing/format, so we search
      // all keys case-insensitively instead of doing a direct lookup.
      const result = await fhevm.userDecrypt(
        [{ handle: handleHex, contractAddress: deployments.confidentialUSDC }],
        keypair.privateKey,
        keypair.publicKey,
        signature.replace("0x", ""),
        contractAddresses,
        address,
        startTimeStamp,
        durationDays,
      );

      console.log("userDecrypt result keys:", Object.keys(result));

      // Find the value regardless of how the SDK formats the key
      const clearBalance =
        result[handleHex] ??
        result[handleHex.toLowerCase()] ??
        result[handleHex.toUpperCase()] ??
        Object.values(result)[0];

      if (clearBalance == null) return "0";
      return (Number(clearBalance) / 1e6).toFixed(6);
    } catch (err) {
      console.error("Decrypt balance error — full details:", {
        message: err?.message,
        cause:   err?.cause,
        stack:   err?.stack,
      });
      return null;
    }
  }, [cUsdcContract, fhevm, address, signer]);

  // ── USDC helpers ──────────────────────────────────────────────────────
  const getUsdcBalance = useCallback(async (addr) => {
    if (!usdcContract) return "0";
    return (await usdcContract.balanceOf(addr || address)).toString();
  }, [usdcContract, address]);

  const approveUsdcForWrap = useCallback(async (amount) => {
    if (!usdcContract) throw new Error("Not connected");
    return (await usdcContract.approve(
      deployments.confidentialUSDC,
      parseUnits(amount.toString(), 6),
    )).wait();
  }, [usdcContract]);

  const wrapUsdc = useCallback(async (amount) => {
    if (!cUsdcContract) throw new Error("Not connected");
    return (await cUsdcContract.wrap(parseUnits(amount.toString(), 6))).wait();
  }, [cUsdcContract]);

  const unwrapCUsdc = useCallback(async (amount) => {
    if (!cUsdcContract) throw new Error("Not connected");
    return (await cUsdcContract.unwrap(parseUnits(amount.toString(), 6))).wait();
  }, [cUsdcContract]);

  // ── Payroll helpers ───────────────────────────────────────────────────
  const addEmployee = useCallback(async (employeeAddr, salaryUsdc, payPeriodDays) => {
    if (!payrollContract) throw new Error("Not connected");
    const { handle, inputProof } = await encryptAmount(deployments.confidentialPayroll, salaryUsdc);
    return (await payrollContract.addEmployee(employeeAddr, handle, inputProof, payPeriodDays * 86400)).wait();
  }, [payrollContract, encryptAmount]);

  const updateSalary = useCallback(async (employeeAddr, newSalaryUsdc) => {
    if (!payrollContract) throw new Error("Not connected");
    const { handle, inputProof } = await encryptAmount(deployments.confidentialPayroll, newSalaryUsdc);
    return (await payrollContract.updateSalary(employeeAddr, handle, inputProof)).wait();
  }, [payrollContract, encryptAmount]);

  const deactivateEmployee = useCallback(async (employeeAddr) => {
    if (!payrollContract) throw new Error("Not connected");
    return (await payrollContract.deactivateEmployee(employeeAddr)).wait();
  }, [payrollContract]);

  const payEmployee = useCallback(async (employeeAddr) => {
    if (!payrollContract) throw new Error("Not connected");
    return (await payrollContract.payEmployee(employeeAddr)).wait();
  }, [payrollContract]);

  const runPayroll = useCallback(async () => {
    if (!payrollContract) throw new Error("Not connected");
    return (await payrollContract.runPayroll()).wait();
  }, [payrollContract]);

  const getEmployeeInfo = useCallback(async (employeeAddr) => {
    if (!payrollContract) return null;
    const info = await payrollContract.getEmployeeInfo(employeeAddr);
    return {
      active:               info[0],
      lastPaymentTimestamp: Number(info[1]),
      payPeriodSeconds:     Number(info[2]),
      paymentDue:           info[3],
    };
  }, [payrollContract]);

  const getAllEmployees = useCallback(async () => {
    if (!payrollContract) return [];
    const count = Number(await payrollContract.getEmployeeCount());
    const list  = [];
    for (let i = 0; i < count; i++) {
      const addr = await payrollContract.getEmployeeAt(i);
      const info = await getEmployeeInfo(addr);
      list.push({ address: addr, ...info });
    }
    return list;
  }, [payrollContract, getEmployeeInfo]);

  const checkRole = useCallback(async (roleConstant) => {
    if (!payrollContract || !address) return false;
    const roleHash = await payrollContract[roleConstant]();
    return payrollContract.hasRole(roleHash, address);
  }, [payrollContract, address]);

  // isFheReady is the single source of truth for "safe to call encryptAmount".
  // It is true only when the FHE instance is fully initialised AND the wallet
  // is connected. Components should gate any FHE call behind this flag.
  const isFheReady = !!fhevm && isConnected && !isInitializing;

  return {
    isConnected, isInitializing, isFheReady, error, address, chainId, fhevm,
    cUsdcContract, payrollContract, usdcContract,
    getUsdcBalance, approveUsdcForWrap,
    wrapUsdc, unwrapCUsdc, decryptMyBalance,
    addEmployee, updateSalary, deactivateEmployee,
    payEmployee, runPayroll, getAllEmployees, getEmployeeInfo, checkRole,
    encryptAmount,
    deployments,
  };
}