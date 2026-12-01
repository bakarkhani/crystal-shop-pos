import { useEffect, useState } from "react";
import { auth } from "./auth";

// Current auth state for React components. The first render is always
// "loading" so server-rendered and client HTML match (no hydration mismatch).
export function useAuth() {
  const [state, setState] = useState({ status: "loading", user: null, profile: null, offline: false, message: "" });
  useEffect(() => {
    setState(auth.getState());
    return auth.subscribe(setState);
  }, []);
  return state;
}
