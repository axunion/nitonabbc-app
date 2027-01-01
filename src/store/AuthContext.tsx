import type { JSX } from "@solidjs/web";
import { type Accessor, createContext, useContext } from "solid-js";
import type { AuthUser } from "./auth.ts";

type AuthContextValue = {
  user: Accessor<AuthUser>;
  refetch: () => void;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue>();

type AuthProviderProps = {
  user: Accessor<AuthUser>;
  refetch: () => void;
  logout: () => Promise<void>;
  children: JSX.Element;
};

export function AuthProvider(props: AuthProviderProps) {
  return (
    <AuthContext
      value={{ user: props.user, refetch: props.refetch, logout: props.logout }}
    >
      {props.children}
    </AuthContext>
  );
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
