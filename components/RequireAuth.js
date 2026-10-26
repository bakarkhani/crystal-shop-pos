import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { isLoggedIn } from "../lib/auth";

export default function RequireAuth({ children }) {
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [ok, setOk] = useState(false);

  useEffect(() => {
    if (isLoggedIn()) {
      setOk(true);
    } else {
      router.replace("/login");
    }
    setChecked(true);
  }, [router]);

  if (!checked || !ok) {
    return (
      <div className="container">
        <p className="hint">Checking session…</p>
      </div>
    );
  }

  return children;
}
