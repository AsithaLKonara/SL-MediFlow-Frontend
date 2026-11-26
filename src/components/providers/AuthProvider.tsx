"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";

export interface User {
  id: string;
  fullName: string;
  email: string;
  role: string;
  departmentId?: string | null;
  department?: string | null;
  feeOptions?: number[];
  consultationFee?: number;
  feeType?: string;
  permissions?: string[];
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  login: (token: string, user: User) => void;
  logout: () => void;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    const validateSession = async () => {
      try {
        // DEFECT-SEC-03: Never persist sensitive JWT tokens in localStorage.
        // Purge any legacy/stale JWT stored in localStorage.
        localStorage.removeItem("token");
        localStorage.removeItem("amaz_token");

        const storedUserStr = localStorage.getItem("user");
        if (storedUserStr) {
          try {
            setUser(JSON.parse(storedUserStr));
          } catch {
            localStorage.removeItem("user");
          }
        }

        // If on a public display/kiosk or auth route with no stored session,
        // skip probing /auth/refresh to eliminate false-positive 401s and console error spam
        const isPublicRoute = [
          "/customer-display",
          "/login",
          "/register",
          "/forgot-password",
          "/verify-email",
          "/reports",
          "/lab-report-preview"
        ].some(route => pathname?.startsWith(route));

        if (isPublicRoute) {
          setIsLoading(false);
          return;
        }

        // Attempt pure HttpOnly cookie refresh
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/refresh`, {
          credentials: "include"
        });
        
        if (!res.ok) {
          throw new Error("No session");
        }
        
        const data = await res.json();
        setToken(data.token);
        setUser(data.user);
        // Persist only non-sensitive user metadata for instant offline display
        localStorage.setItem("user", JSON.stringify(data.user));
        document.cookie = `mediflow_token=active; path=/; max-age=604800; SameSite=Lax`;
        document.cookie = `mediflow_role=${encodeURIComponent(data.user.role)}; path=/; max-age=604800; SameSite=Lax`;
        document.cookie = `amaz_token=active; path=/; max-age=604800; SameSite=Lax`;
        document.cookie = `amaz_role=${encodeURIComponent(data.user.role)}; path=/; max-age=604800; SameSite=Lax`;
      } catch (error: any) {
        if (error.message !== "No session" && error.message !== "Invalid session") {
          console.error("Session validation failed:", error);
        }
        localStorage.removeItem("user");
        localStorage.removeItem("token");
        localStorage.removeItem("amaz_token");
        localStorage.removeItem("mediflow_token");
        document.cookie = "mediflow_token=; path=/; max-age=0";
        document.cookie = "mediflow_role=; path=/; max-age=0";
        document.cookie = "amaz_token=; path=/; max-age=0";
        document.cookie = "amaz_role=; path=/; max-age=0";
        setToken(null);
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    };

    validateSession();
  }, [pathname]);

  const login = (newToken: string, newUser: User) => {
    setToken(newToken);
    setUser(newUser);
    // DEFECT-SEC-03: Never persist sensitive JWT in localStorage.
    localStorage.removeItem("token");
    localStorage.removeItem("amaz_token");
    localStorage.setItem("user", JSON.stringify(newUser));
    document.cookie = `mediflow_token=active; path=/; max-age=604800; SameSite=Lax`;
    document.cookie = `mediflow_role=${encodeURIComponent(newUser.role)}; path=/; max-age=604800; SameSite=Lax`;
    document.cookie = `amaz_token=active; path=/; max-age=604800; SameSite=Lax`;
    document.cookie = `amaz_role=${encodeURIComponent(newUser.role)}; path=/; max-age=604800; SameSite=Lax`;
  };

  const logout = async () => {
    // Attempt to close shift if applicable
    if (user && token) {
      const roleStr = user.role.toLowerCase();
      if (roleStr === "doctor") {
        try {
          await fetch(`${process.env.NEXT_PUBLIC_API_URL}/reception/doctors/${user.id}/out`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` }
          });
        } catch (e) {
          console.error("Failed to checkout doctor shift", e);
        }
      }
      // For Nurse and Receptionist, we could add similar logic if backend supports it.
    }

    try {
      await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/logout`, {
        method: "POST",
        credentials: "include"
      });
    } catch (e) {
      console.error("Failed to logout from server", e);
    }

    setToken(null);
    setUser(null);
    localStorage.removeItem("token");
    localStorage.removeItem("amaz_token");
    localStorage.removeItem("user");
    document.cookie = "mediflow_token=; path=/; max-age=0";
    document.cookie = "mediflow_role=; path=/; max-age=0";
    document.cookie = "amaz_token=; path=/; max-age=0";
    document.cookie = "amaz_role=; path=/; max-age=0";
    if (typeof window !== "undefined") {
      window.location.href = "/login";
    } else {
      router.push("/login");
    }
  };

  return (
    <AuthContext.Provider value={{ user, token, login, logout, isLoading }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
