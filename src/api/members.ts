import type { Member } from "@/types/bulletin.ts";

export type AdminMember = {
  id: number;
  name: string;
  role: "admin" | "member";
  serviceRoles: string[];
  lineUserId: string | null;
  inviteToken: string;
  inviteUsed: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export async function fetchMembers(): Promise<Member[]> {
  const res = await fetch("/api/members");
  if (!res.ok) return [];
  return res.json() as Promise<Member[]>;
}

export async function fetchAdminMembers(): Promise<AdminMember[]> {
  const res = await fetch("/api/admin/members");
  if (!res.ok) throw new Error("Failed to fetch members");
  return res.json() as Promise<AdminMember[]>;
}

export async function createMember(payload: {
  name: string;
  role: "admin" | "member";
  serviceRoles: string[];
}): Promise<void> {
  const res = await fetch("/api/admin/members", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("Failed to create member");
}

export async function updateMember(
  id: number,
  payload: { name: string; role: "admin" | "member"; serviceRoles: string[] },
): Promise<void> {
  const res = await fetch(`/api/admin/members/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("Failed to update member");
}

export async function deactivateMember(id: number): Promise<void> {
  const res = await fetch(`/api/admin/members/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error("Failed to deactivate member");
}

export async function reinviteMember(id: number): Promise<void> {
  const res = await fetch(`/api/admin/members/${id}/reinvite`, {
    method: "POST",
  });
  if (!res.ok) throw new Error("Failed to reinvite member");
}

export async function reactivateMember(id: number): Promise<void> {
  const res = await fetch(`/api/admin/members/${id}/reactivate`, {
    method: "POST",
  });
  if (!res.ok) throw new Error("Failed to reactivate member");
}
