"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";

// Set when the server rejects the saved token (401) so the login page can
// tell the user their session expired instead of showing an empty dashboard.
const SESSION_EXPIRED_KEY = "eventvista_session_expired";

export interface Project {
  _id: string;
  name: string;
  client: string;
  event: string;
  eventType: 'Wedding' | 'Conference' | 'Gala Dinner';
  eventDate?: string;
  location: string;
  status: 'Draft' | 'In Progress' | 'Review' | 'Final';
  thumbnail: string;
  sceneCount: number;
  budget: number;
  currency: string;
  billingStatus: 'pending' | 'paid' | 'cancelled';
  venueId?: string;
  customScenes?: Array<{
    name: string;
    src: string;
    width?: number;
    height?: number;
  }>;
  customScenesOnly?: boolean;
  data?: any;
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  agencyName: string;
  role?: "agency" | "admin";
  phone?: string;
  address?: string;
  customFurniture?: Array<{
    id: string;
    label: string;
    views: {
      front: string;
      back?: string;
      left?: string;
      right?: string;
    };
    defaultWidth: number;
    defaultHeight: number;
  }>;
  custom3DFurniture?: Array<{
    id: string;
    label: string;
    price: number;
    glbPath: string;
    createdAt: string;
  }>;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  updateUser: (data: Partial<User>) => void;
  saveProfile: (data: Partial<User> & { currentPassword?: string; newPassword?: string }) => Promise<void>;
  deleteAccount: (password: string) => Promise<void>;
  isLoggedIn: boolean;
  loading: boolean;
  projects: Project[];
  fetchProjects: () => Promise<void>;
  createProject: (data: Partial<Project>) => Promise<void>;
  updateProject: (id: string, data: Partial<Project>) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  removeCustomFurniture: (itemId: string) => Promise<boolean>;
  removeCustom3DFurniture: (itemId: string) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  // `loading` stays true until the client has read localStorage.
  // Components that redirect based on auth (e.g. dashboard) must wait for
  // loading === false before acting so they don't redirect on first render.
  // suppressHydrationWarning on the wrapping div handles the SSR mismatch.
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const expiredHandledRef = useRef(false);

  // The login token lasts 7 days. When the server rejects it (401) the app
  // must not keep showing a logged-in but empty dashboard: clear the dead
  // session, remember why, and send the user to the login page, which shows
  // the "session expired" notice once.
  const expireSession = useCallback(() => {
    if (expiredHandledRef.current) return;
    expiredHandledRef.current = true;
    setUser(null);
    setToken(null);
    setProjects([]);
    localStorage.removeItem("eventvista_user");
    localStorage.removeItem("eventvista_token");
    localStorage.setItem(SESSION_EXPIRED_KEY, "1");
    router.push("/login");
  }, [router]);

  useEffect(() => {
    const savedUser = localStorage.getItem("eventvista_user");
    const savedToken = localStorage.getItem("eventvista_token");
    if (savedUser && savedToken) {
      setUser(JSON.parse(savedUser));
      setToken(savedToken);
    }
    setLoading(false);
  }, []);

  // Refresh profile (role, etc.) from server when we have a token
  useEffect(() => {
    if (loading || !token) return;
    (async () => {
      try {
        const res = await fetch("/api/auth/me", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          expireSession();
          return;
        }
        if (!res.ok) return;
        const data = await res.json();
        if (data.user) {
          const u = { ...data.user, role: data.user.role ?? "agency" };
          setUser(u);
          localStorage.setItem("eventvista_user", JSON.stringify(u));
        }
      } catch {
        /* ignore */
      }
    })();
  }, [loading, token]);

  const login = async (email: string, password: string) => {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Login failed");
    const u = { ...data.user, role: data.user.role ?? "agency" };
    setUser(u);
    setToken(data.token);
    expiredHandledRef.current = false;
    localStorage.setItem("eventvista_user", JSON.stringify(u));
    localStorage.setItem("eventvista_token", data.token);
    router.push("/dashboard");
  };

  const signup = async (name: string, email: string, password: string) => {
    const res = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Signup failed");
    const u = { ...data.user, role: data.user.role ?? "agency" };
    setUser(u);
    setToken(data.token);
    expiredHandledRef.current = false;
    localStorage.setItem("eventvista_user", JSON.stringify(u));
    localStorage.setItem("eventvista_token", data.token);
    router.push("/dashboard");
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    setProjects([]);
    localStorage.removeItem("eventvista_user");
    localStorage.removeItem("eventvista_token");
    router.push("/");
  };

  const updateUser = (data: Partial<User>) => {
    if (user) {
      const updatedUser = { ...user, ...data };
      setUser(updatedUser);
      localStorage.setItem("eventvista_user", JSON.stringify(updatedUser));
    }
  };

  const saveProfile = async (data: Partial<User> & { currentPassword?: string; newPassword?: string }) => {
    if (!token) throw new Error("Not authenticated");
    const res = await fetch("/api/auth/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(data),
    });
    const json = await res.json();
    if (res.status === 401) {
      expireSession();
      throw new Error(json.error || "Session expired");
    }
    if (!res.ok) throw new Error(json.error || "Update failed");
    const updatedUser = { ...user, ...json.user } as User;
    setUser(updatedUser);
    localStorage.setItem("eventvista_user", JSON.stringify(updatedUser));
  };

  const deleteAccount = async (password: string) => {
    if (!token) throw new Error("Not authenticated");
    const res = await fetch("/api/auth/me", {
      method: "DELETE",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ password }),
    });
    const json = await res.json();
    if (res.status === 401) {
      expireSession();
      throw new Error(json.error || "Session expired");
    }
    if (!res.ok) throw new Error(json.error || "Delete failed");
    setUser(null);
    setToken(null);
    setProjects([]);
    localStorage.removeItem("eventvista_user");
    localStorage.removeItem("eventvista_token");
    router.push("/");
  };

  const fetchProjects = async () => {
    if (!token) return;
    const res = await fetch("/api/projects", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      expireSession();
      return;
    }
    const data = await res.json();
    if (res.ok) setProjects(data);
  };

  const createProject = async (projectData: Partial<Project>): Promise<Project | void> => {
    if (!token) return;
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(projectData),
    });
    const data = await res.json();
    if (res.status === 401) {
      expireSession();
      throw new Error(data.error || "Session expired");
    }
    if (!res.ok) throw new Error(data.error || "Failed to create project");
    setProjects(prev => [data, ...prev]);
    return data as Project;
  };

  const updateProject = async (id: string, projectData: Partial<Project>) => {
    if (!token) return;
    const res = await fetch(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(projectData),
    });
    const data = await res.json();
    if (res.status === 401) {
      expireSession();
      throw new Error(data.error || "Session expired");
    }
    if (!res.ok) throw new Error(data.error || "Failed to update project");
    setProjects(prev => prev.map(p => p._id === id ? data : p));
  };

  const deleteProject = async (id: string) => {
    if (!token) return;
    const res = await fetch(`/api/projects/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (res.status === 401) {
      expireSession();
      throw new Error(data.error || "Session expired");
    }
    if (!res.ok) throw new Error(data.error || "Failed to delete project");
    setProjects(prev => prev.filter(p => p._id !== id));
  };

  const removeCustomFurniture = async (itemId: string): Promise<boolean> => {
    if (!token) return false;
    const res = await fetch(`/api/furniture/user/${encodeURIComponent(itemId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      expireSession();
      return false;
    }
    if (res.ok) {
      setUser((prev) => {
        if (!prev) return null;
        const updated = {
          ...prev,
          customFurniture: (prev.customFurniture || []).filter((f) => f.id !== itemId),
        };
        localStorage.setItem("eventvista_user", JSON.stringify(updated));
        return updated;
      });
      return true;
    }
    return false;
  };

  const removeCustom3DFurniture = async (itemId: string): Promise<boolean> => {
    if (!token) return false;
    const res = await fetch(`/api/furniture/3d?id=${encodeURIComponent(itemId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      expireSession();
      return false;
    }
    if (res.ok) {
      const data = await res.json();
      setUser((prev) => {
        if (!prev) return null;
        const updated = {
          ...prev,
          custom3DFurniture: data.items ?? (prev.custom3DFurniture || []).filter((f) => f.id !== itemId),
        };
        localStorage.setItem("eventvista_user", JSON.stringify(updated));
        return updated;
      });
      return true;
    }
    return false;
  };

  return (
    <AuthContext.Provider value={{
      user,
      token,
      login,
      signup,
      logout,
      updateUser,
      saveProfile,
      deleteAccount,
      isLoggedIn: !!user,
      loading,
      projects,
      fetchProjects,
      createProject,
      updateProject,
      deleteProject,
      removeCustomFurniture,
      removeCustom3DFurniture,
    }}>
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
