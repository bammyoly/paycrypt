import { Routes, Route } from 'react-router-dom'
import Home from '../pages/Home'
import Dashboard from '../pages/Dashboard'
import WrapUSDC from '../pages/WrapUSDC'
import Payments from '../pages/Payments'

const RouterCOnfig = () => {
    return(
        <div>
            <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/wrapusdc" element={<WrapUSDC />} />
                <Route path="/payments" element={<Payments />} />
            </Routes>
        </div>
    )
}

export default RouterCOnfig