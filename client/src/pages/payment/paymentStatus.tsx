import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { callApi } from "../../config/api";

type NormalizedPaymentStatus = "SUCCESS" | "FAILED" | "PENDING" | "UNKNOWN";

const normalizeStatus = (status: string | null): NormalizedPaymentStatus => {
    if (!status) return "UNKNOWN";
    const upper = status.trim().toUpperCase();
    if (upper === "TXN_SUCCESS" || upper === "PAID" || upper === "SUCCESS") {
        return "SUCCESS";
    }
    if (upper === "TXN_FAILURE" || upper === "FAILED" || upper === "CANCELLED") {
        return "FAILED";
    }
    if (upper === "PENDING" || upper === "TXN_PENDING") {
        return "PENDING";
    }
    return "UNKNOWN";
};

const DeriveAndShowPymtStatus: React.FC = () => {
    const { orderId } = useParams<{ orderId: string }>();
    const [paymtSts, setPymtSts] = useState<string | null>(null);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);
    const [copied, setCopied] = useState<boolean>(false);

    const fetchPaymentStatus = async () => {
        if (!orderId) {
            setError("No order reference provided in the URL.");
            setLoading(false);
            return;
        }

        setLoading(true);
        setError(null);

        try {
            const res = await callApi(
                `/payment/status/${encodeURIComponent(orderId)}`,
                "GET"
            );
            console.log("payment status fetched:", res);

            if (res?.success && res.data) {
                setPymtSts(res.data);
            } else {
                setError(res?.message || "Unable to retrieve payment status from the server.");
            }
        } catch (err: any) {
            console.error("Error fetching payment status:", err);
            setError(err?.message || "An unexpected error occurred while fetching payment status.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchPaymentStatus();
    }, [orderId]);

    const handleCopyOrderId = () => {
        if (!orderId) return;
        navigator.clipboard.writeText(orderId);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const statusType = normalizeStatus(paymtSts);

    return (
        <main className="bg-gray-950 text-gray-200 min-h-screen flex items-center justify-center px-4 py-16 relative overflow-hidden">
            {/* Ambient Background Glows depending on status */}
            {statusType === "SUCCESS" && (
                <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
            )}
            {statusType === "FAILED" && (
                <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-rose-500/10 rounded-full blur-3xl pointer-events-none" />
            )}
            {statusType === "PENDING" && (
                <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
            )}

            <div className="max-w-md w-full bg-gray-900/90 border border-gray-800 rounded-3xl p-8 sm:p-10 shadow-2xl backdrop-blur-md relative text-center">
                {/* ── 1. LOADING STATE ── */}
                {loading && (
                    <div className="py-8 space-y-5">
                        <div className="relative w-20 h-20 mx-auto flex items-center justify-center">
                            <div className="absolute inset-0 rounded-full border-2 border-violet-500/20 animate-ping" />
                            <div className="w-16 h-16 rounded-full border-4 border-violet-500/20 border-t-violet-500 animate-spin" />
                        </div>
                        <div className="space-y-1">
                            <h2 className="text-xl font-bold text-white">Checking Payment Status</h2>
                            <p className="text-gray-400 text-sm animate-pulse">
                                Retrieving latest transaction records...
                            </p>
                        </div>
                    </div>
                )}

                {/* ── 2. ERROR STATE ── */}
                {!loading && error && (
                    <div className="py-4 space-y-6">
                        <div className="w-20 h-20 bg-rose-500/10 text-rose-400 border-2 border-rose-500/20 rounded-full flex items-center justify-center mx-auto shadow-[0_0_30px_rgba(244,63,94,0.2)]">
                            <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                            </svg>
                        </div>

                        <div className="space-y-2">
                            <span className="text-xs font-semibold tracking-wider uppercase text-rose-400 bg-rose-950/70 border border-rose-800/80 px-3 py-1 rounded-full">
                                Verification Error
                            </span>
                            <h1 className="text-2xl font-extrabold text-white pt-2">Unable to Load Status</h1>
                            <p className="text-gray-400 text-sm leading-relaxed">{error}</p>
                        </div>

                        {orderId && (
                            <div className="bg-gray-950/70 border border-gray-800 rounded-2xl p-4 text-left text-xs">
                                <div className="flex justify-between items-center text-gray-400">
                                    <span>Order Reference:</span>
                                    <span className="font-mono text-gray-200 select-all truncate max-w-[200px]">{orderId}</span>
                                </div>
                            </div>
                        )}

                        <div className="flex flex-col gap-3 pt-2">
                            <button
                                onClick={fetchPaymentStatus}
                                className="w-full py-3.5 bg-violet-600 hover:bg-violet-500 text-white font-semibold rounded-xl transition-all shadow-lg shadow-violet-600/20 cursor-pointer flex items-center justify-center gap-2"
                            >
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                                </svg>
                                Try Again
                            </button>
                            <Link
                                to="/"
                                className="w-full py-3 bg-gray-800 hover:bg-gray-700 text-gray-300 font-medium rounded-xl transition-colors text-center text-sm"
                            >
                                Return to Home
                            </Link>
                        </div>
                    </div>
                )}

                {/* ── 3. SUCCESS STATE ── */}
                {!loading && !error && statusType === "SUCCESS" && (
                    <div className="py-4 space-y-6 animate-in zoom-in-95 duration-300">
                        <div className="w-20 h-20 bg-emerald-500/20 text-emerald-400 border-2 border-emerald-500/30 rounded-full flex items-center justify-center mx-auto shadow-[0_0_30px_rgba(16,185,129,0.25)]">
                            <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                            </svg>
                        </div>

                        <div className="space-y-2">
                            <span className="text-xs font-semibold tracking-wider uppercase text-emerald-400 bg-emerald-950/70 border border-emerald-800/80 px-3 py-1 rounded-full">
                                Payment Completed
                            </span>
                            <h1 className="text-3xl font-extrabold text-white tracking-tight pt-2">
                                Payment Successful!
                            </h1>
                            <p className="text-gray-400 text-sm leading-relaxed max-w-sm mx-auto">
                                Your transaction has been verified and confirmed successfully.
                            </p>
                        </div>

                        {/* Order Reference Card */}
                        <div className="bg-gray-950/70 border border-gray-800 rounded-2xl p-4 text-left space-y-3 text-xs">
                            <div className="flex justify-between items-center text-gray-400">
                                <span>Status</span>
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                    {paymtSts || "SUCCESS"}
                                </span>
                            </div>

                            {orderId && (
                                <div className="flex justify-between items-center pt-2 border-t border-gray-800/80">
                                    <span className="text-gray-500">Order ID:</span>
                                    <div className="flex items-center gap-2">
                                        <span className="font-mono text-gray-200 select-all truncate max-w-[190px]">
                                            {orderId}
                                        </span>
                                        <button
                                            onClick={handleCopyOrderId}
                                            title="Copy Order ID"
                                            className="text-gray-400 hover:text-violet-400 transition-colors p-1 cursor-pointer"
                                        >
                                            {copied ? (
                                                <span className="text-xs text-emerald-400 font-semibold">Copied!</span>
                                            ) : (
                                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                                </svg>
                                            )}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Confirmation note */}
                        <div className="bg-emerald-950/20 border border-emerald-800/30 rounded-2xl p-3.5 text-xs text-emerald-300/90 leading-relaxed text-left flex items-start gap-2.5">
                            <svg className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                            <span>Your session and payment records have been updated in your account.</span>
                        </div>

                        {/* Action Link */}
                        <div className="pt-2">
                            <Link
                                to="/"
                                className="w-full py-3.5 bg-gray-800 hover:bg-gray-700 text-gray-200 font-medium rounded-xl transition-colors block text-center border border-gray-700 text-sm"
                            >
                                Back to Home
                            </Link>
                        </div>
                    </div>
                )}

                {/* ── 4. PENDING STATE (STATIC WITH MANUAL REFRESH) ── */}
                {!loading && !error && statusType === "PENDING" && (
                    <div className="py-4 space-y-6 animate-in zoom-in-95 duration-300">
                        <div className="w-20 h-20 bg-amber-500/10 text-amber-400 border-2 border-amber-500/20 rounded-full flex items-center justify-center mx-auto shadow-[0_0_30px_rgba(245,158,11,0.2)]">
                            <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                        </div>

                        <div className="space-y-2">
                            <span className="text-xs font-semibold tracking-wider uppercase text-amber-400 bg-amber-950/70 border border-amber-800/80 px-3 py-1 rounded-full">
                                Pending Confirmation
                            </span>
                            <h1 className="text-3xl font-extrabold text-white tracking-tight pt-2">
                                Payment Pending
                            </h1>
                            <p className="text-gray-400 text-sm leading-relaxed max-w-sm mx-auto">
                                Your payment is currently being processed by the bank or gateway. If money has been debited, your transaction will update shortly.
                            </p>
                        </div>

                        {/* Order Reference Card */}
                        <div className="bg-gray-950/70 border border-gray-800 rounded-2xl p-4 text-left space-y-3 text-xs">
                            <div className="flex justify-between items-center text-gray-400">
                                <span>Status</span>
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                                    {paymtSts || "PENDING"}
                                </span>
                            </div>

                            {orderId && (
                                <div className="flex justify-between items-center pt-2 border-t border-gray-800/80">
                                    <span className="text-gray-500">Order ID:</span>
                                    <div className="flex items-center gap-2">
                                        <span className="font-mono text-gray-200 select-all truncate max-w-[190px]">
                                            {orderId}
                                        </span>
                                        <button
                                            onClick={handleCopyOrderId}
                                            title="Copy Order ID"
                                            className="text-gray-400 hover:text-violet-400 transition-colors p-1 cursor-pointer"
                                        >
                                            {copied ? (
                                                <span className="text-xs text-emerald-400 font-semibold">Copied!</span>
                                            ) : (
                                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                                </svg>
                                            )}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Manual Refresh Button */}
                        <div className="flex flex-col gap-3 pt-2">
                            <button
                                onClick={fetchPaymentStatus}
                                className="w-full py-3.5 bg-violet-600 hover:bg-violet-500 text-white font-semibold rounded-xl transition-all shadow-lg shadow-violet-600/20 cursor-pointer flex items-center justify-center gap-2 text-sm"
                            >
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                                </svg>
                                Refresh Status
                            </button>

                            <Link
                                to="/"
                                className="w-full py-3 bg-gray-800 hover:bg-gray-700 text-gray-300 font-medium rounded-xl transition-colors text-center text-sm"
                            >
                                Return to Home
                            </Link>
                        </div>
                    </div>
                )}

                {/* ── 5. FAILED / UNKNOWN STATE ── */}
                {!loading && !error && (statusType === "FAILED" || statusType === "UNKNOWN") && (
                    <div className="py-4 space-y-6 animate-in zoom-in-95 duration-300">
                        <div className="w-20 h-20 bg-rose-500/10 text-rose-400 border-2 border-rose-500/20 rounded-full flex items-center justify-center mx-auto shadow-[0_0_30px_rgba(244,63,94,0.2)]">
                            <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </div>

                        <div className="space-y-2">
                            <span className="text-xs font-semibold tracking-wider uppercase text-rose-400 bg-rose-950/70 border border-rose-800/80 px-3 py-1 rounded-full">
                                Transaction Incomplete
                            </span>
                            <h1 className="text-3xl font-extrabold text-white tracking-tight pt-2">
                                Payment Failed
                            </h1>
                            <p className="text-gray-400 text-sm leading-relaxed max-w-sm mx-auto">
                                The transaction was declined or could not be completed by the payment provider.
                            </p>
                        </div>

                        {/* Order Reference Card */}
                        <div className="bg-gray-950/70 border border-gray-800 rounded-2xl p-4 text-left space-y-3 text-xs">
                            <div className="flex justify-between items-center text-gray-400">
                                <span>Status</span>
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">
                                    <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                                    {paymtSts || "FAILED"}
                                </span>
                            </div>

                            {orderId && (
                                <div className="flex justify-between items-center pt-2 border-t border-gray-800/80">
                                    <span className="text-gray-500">Order ID:</span>
                                    <div className="flex items-center gap-2">
                                        <span className="font-mono text-gray-200 select-all truncate max-w-[190px]">
                                            {orderId}
                                        </span>
                                        <button
                                            onClick={handleCopyOrderId}
                                            title="Copy Order ID"
                                            className="text-gray-400 hover:text-violet-400 transition-colors p-1 cursor-pointer"
                                        >
                                            {copied ? (
                                                <span className="text-xs text-emerald-400 font-semibold">Copied!</span>
                                            ) : (
                                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                                </svg>
                                            )}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Refund reassurance note */}
                        <div className="bg-gray-950/40 border border-gray-800/80 rounded-2xl p-3.5 text-xs text-gray-400 leading-relaxed text-left flex items-start gap-2.5">
                            <svg className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                            </svg>
                            <span>
                                <strong>Was money debited?</strong> If your account was charged, the amount will be refunded automatically by your bank within 3–5 business days.
                            </span>
                        </div>

                        {/* Actions */}
                        <div className="flex flex-col gap-3 pt-2">
                            <button
                                onClick={fetchPaymentStatus}
                                className="w-full py-3.5 bg-violet-600 hover:bg-violet-500 text-white font-semibold rounded-xl transition-all shadow-lg shadow-violet-600/20 cursor-pointer flex items-center justify-center gap-2 text-sm"
                            >
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                                </svg>
                                Check Status Again
                            </button>
                            <Link
                                to="/"
                                className="w-full py-3 bg-gray-800 hover:bg-gray-700 text-gray-300 font-medium rounded-xl transition-colors text-center text-sm"
                            >
                                Return to Home
                            </Link>
                        </div>
                    </div>
                )}
            </div>
        </main>
    );
};

export default DeriveAndShowPymtStatus;
