import { pageHead } from "@/lib/page-head";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/hooks/useAuth";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useServerFn } from "@tanstack/react-start";
import { resetDriverPassword, resetOfficePassword } from "@/lib/accounts.functions";
import { isDriverAccount, isPasswordResetOwner } from "@/lib/account-password";
import { fmtDate } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/usuarios")({
  head: () => pageHead("Usuários", "Gestão autorizada de acessos ao sistema."), component: UsersPage });

const ROLES = ["administrador", "operacional", "consulta", "conferente", "financeiro", "motorista"] as const;

function UsersPage() {
  const { isAdmin, user } = useAuth();
  const canResetAnyPassword = isAdmin && isPasswordResetOwner(user?.email);
  const qc = useQueryClient();
  const reset = useServerFn(resetDriverPassword);
  const resetOffice = useServerFn(resetOfficePassword);
  const [resetTarget, setResetTarget] = useState<{ id: string; nome: string; email: string | null } | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetReason, setResetReason] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  const { data: users = [] } = useQuery({
    queryKey: ["users-all"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data: profiles } = await supabase.from("profiles").select("*").order("created_at");
      const { data: roles } = await supabase.from("user_roles").select("*");
      return (profiles ?? []).map((p) => ({
        ...p,
        roles: (roles ?? []).filter((r) => r.user_id === p.id).map((r) => r.role),
      }));
    },
  });

  const setRole = useMutation({
    mutationFn: async ({ userId, role }: any) => {
      const { error } = await supabase.rpc("gerenciar_acesso", { _user: userId, _status: "ativo", _role: role });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Papel atualizado"); qc.invalidateQueries({ queryKey: ["users-all"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  const { data: motoristas = [] } = useQuery({
    queryKey: ["motoristas-link"],
    enabled: isAdmin,
    queryFn: async () => (await supabase.from("motoristas").select("id,nome,user_id").order("nome")).data ?? [],
  });
  const link = useMutation({
    mutationFn: async ({ userId, motoristaId }: { userId: string; motoristaId: string }) => {
      if (motoristaId === "none") throw new Error("Escolha um motorista para manter o vínculo seguro");
      const {error}=await supabase.rpc("gerenciar_acesso",{_user:userId,_status:"ativo",_role:"motorista",_motorista:motoristaId});
      if(error)throw error;
    },
    onSuccess: () => { toast.success("Vínculo atualizado"); qc.invalidateQueries({ queryKey: ["motoristas-link"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  if (!isAdmin) return <Navigate to="/dashboard" replace />;
  const closeResetDialog = () => {
    setResetTarget(null);
    setNewPassword("");
    setConfirmPassword("");
    setResetReason("");
  };
  const handleOfficeReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (newPassword.length < 8) { toast.error("A senha deve ter pelo menos 8 caracteres"); return; }
    if (newPassword !== confirmPassword) { toast.error("As senhas não coincidem"); return; }
    if (resetReason.trim().length < 3) { toast.error("Informe uma justificativa"); return; }
    setSavingPassword(true);
    try {
      await resetOffice({ data: { userId: resetTarget.id, password: newPassword, motivo: resetReason.trim() } });
      toast.success("Senha redefinida com sucesso");
      closeResetDialog();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível redefinir a senha");
    } finally {
      setSavingPassword(false);
    }
  };
  return (
    <div>
      <PageHeader title="Usuários" subtitle="Gestão de acessos e perfis" />
      <div className="bg-card border rounded-md overflow-x-auto">
        <table className="table-erp">
          <thead><tr><th>Nome</th><th>E-mail</th><th>Criado em</th><th>Perfil</th><th>Motorista vinculado</th><th>Acesso</th><th>Recuperação</th></tr></thead>
          <tbody>
            {users.map((u: any) => (
              <tr key={u.id}>
                <td>{u.nome}</td>
                <td className="font-mono text-xs">{u.email}</td>
                <td>{fmtDate(u.created_at)}</td>
                <td>
                  <Select value={u.roles[0]} onValueChange={(role) => setRole.mutate({ userId: u.id, role })}>
                    <SelectTrigger className="h-7 text-xs w-36"><SelectValue placeholder="Aprovar como…" /></SelectTrigger>
                    <SelectContent>{ROLES.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                  </Select>
                </td>
                <td>
                  {u.roles[0] === "motorista" ? (
                    <Select value={motoristas.find((m: any) => m.user_id === u.id)?.id ?? "none"} onValueChange={(motoristaId) => link.mutate({ userId: u.id, motoristaId })}>
                      <SelectTrigger className="h-7 text-xs w-48"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Sem vínculo</SelectItem>
                        {motoristas.filter((m: any) => !m.user_id || m.user_id === u.id).map((m: any) => <SelectItem key={m.id} value={m.id}>{m.nome}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  ) : "—"}
                </td>
                <td><Select value={u.status_acesso} onValueChange={async status => { const { error } = await supabase.rpc("gerenciar_acesso", { _user: u.id, _status: status, _role: u.roles[0] ?? (u.tipo_acesso === "motorista" ? "motorista" : "consulta") }); if (error) toast.error(error.message); else { toast.success("Acesso atualizado"); qc.invalidateQueries(); } }}><SelectTrigger className="w-36"><SelectValue /></SelectTrigger><SelectContent>{["pendente","ativo","inativo"].map(st => <SelectItem key={st} value={st}>{st}</SelectItem>)}</SelectContent></Select></td>
                <td>
                  {!canResetAnyPassword ? "—" : isDriverAccount(u) ? (
                    <Button variant="outline" size="sm" onClick={async () => { const password = window.prompt("Nova senha (mínimo 8 caracteres). Confirme a identidade do motorista antes."); if (!password) return; const motivo = window.prompt("Justificativa da recuperação de acesso"); if (!motivo) return; try { await reset({ data: { userId: u.id, password, motivo } }); toast.success("Acesso por CPF habilitado e senha redefinida"); } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível redefinir a senha"); } }}>Acesso por CPF / senha</Button>
                  ) : (
                    <Button variant="outline" size="sm" onClick={() => setResetTarget({ id: u.id, nome: u.nome ?? "Usuário", email: u.email ?? null })}>Redefinir senha</Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Dialog open={Boolean(resetTarget)} onOpenChange={(open) => { if (!open && !savingPassword) closeResetDialog(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Redefinir senha</DialogTitle>
            <DialogDescription>
              {resetTarget ? `${resetTarget.nome}${resetTarget.email ? ` (${resetTarget.email})` : ""}` : ""}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleOfficeReset} className="space-y-3">
            <div>
              <Label htmlFor="office-new-password" className="text-xs">Nova senha (mínimo 8 caracteres)</Label>
              <Input id="office-new-password" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={8} maxLength={128} autoComplete="new-password" />
            </div>
            <div>
              <Label htmlFor="office-confirm-password" className="text-xs">Confirmar nova senha</Label>
              <Input id="office-confirm-password" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required minLength={8} maxLength={128} autoComplete="new-password" />
            </div>
            <div>
              <Label htmlFor="office-reset-reason" className="text-xs">Justificativa</Label>
              <Input id="office-reset-reason" value={resetReason} onChange={(e) => setResetReason(e.target.value)} required minLength={3} maxLength={300} placeholder="Ex.: Solicitação do usuário" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeResetDialog} disabled={savingPassword}>Cancelar</Button>
              <Button type="submit" disabled={savingPassword}>{savingPassword ? "Salvando..." : "Salvar nova senha"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
