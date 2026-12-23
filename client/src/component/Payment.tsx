import React, { useEffect, useState } from 'react';
import { callApi } from '../config/api.ts';

interface MakePaymentProps {
  setError: (err: string) => void;
  onScriptReady: (ready: boolean) => void;
}

interface PreInitPayment {
  mid: string;
  baseHost:string;
}

const MakePayment: React.FC<MakePaymentProps> = ({ setError, onScriptReady }) => {
  const [preInitPayment, setPreInitPayment] = useState<PreInitPayment | null>(null);

  useEffect(() => {
    callApi("/payment/get-credentials", "GET")
      .then(res => {
        console.log("preInitPayment res", res);
        if (res.success) {
          setPreInitPayment(res.data);
        }else {
          console.log("Unable to get payment credentials ");
          setError("Unable to get payment credentials ");
        }
      })
      .catch(err => {
        setError(err.message);
      })
  }, [])

  useEffect(() => {
    console.log(preInitPayment, "preinitPayment preInitPayment")
    if (preInitPayment) {
      const scriptId = "paytm_karo";
      const baseHost = preInitPayment.baseHost;
      const mid = preInitPayment.mid;
      if (document.getElementById(scriptId)) {
        onScriptReady(true);
        return;
      }

      const script = document.createElement('script');
      script.id = scriptId;
      // script.crossOrigin = "anonymous";
       console.log("mid ", mid, " baseHost ", baseHost);
      script.src = `${baseHost}/merchantpgpui/checkoutjs/merchants/${mid}.js`;
      script.onload = () => onScriptReady(true);
      script.onerror = (errorEvent) => {
        console.error("Failed to load Paytm checkout script ", errorEvent);
        onScriptReady(false);
      };
      document.body.appendChild(script);

      return () => {
        console.log("Unmount of script of paytm payment ")
        const existingScript = document.getElementById(scriptId);
        if (existingScript) {
          document.body.removeChild(existingScript);
        }
      };
    }
    else {
      console.log("Not loaded pymt cred ");
    }
  }, [preInitPayment]);

  return null;
};

export default MakePayment;