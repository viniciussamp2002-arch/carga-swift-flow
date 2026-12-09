CREATE TABLE public.carga_retornos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  carga_id uuid NOT NULL REFERENCES public.cargas(id),
  nota_id uuid NOT NULL REFERENCES public.notas_fiscais(id),
  motivo text NOT NULL DEFAULT '',
  registrado_por uuid,
  registrado_por_nome text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX carga_retornos_carga_idx ON public.carga_retornos(carga_id);
CREATE INDEX carga_retornos_nota_idx ON public.carga_retornos(nota_id);

GRANT SELECT ON public.carga_retornos TO authenticated;
GRANT ALL ON public.carga_retornos TO service_role;
ALTER TABLE public.carga_retornos ENABLE ROW LEVEL SECURITY;
CREATE POLICY carga_retornos_read ON public.carga_retornos FOR SELECT TO authenticated
  USING (private.can_write(auth.uid()) OR private.can_finance(auth.uid()));

COMMENT ON TABLE public.carga_retornos IS 'Notas que saíram em uma carga e voltaram sem entrega (retorno). Append-only; gravado somente por retornar_nota_carga.';

CREATE OR REPLACE FUNCTION public.tg_note_load_preservation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE nid uuid; cid uuid; state text; load_status text; oldj jsonb; newj jsonb; desfaz_cancelada boolean; retorno boolean;
BEGIN
 IF TG_OP<>'INSERT' THEN oldj:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN newj:=to_jsonb(NEW); END IF;
 FOR cid IN SELECT DISTINCT v FROM unnest(ARRAY[(oldj->>'carga_entrada_id')::uuid,(newj->>'carga_entrada_id')::uuid]) v WHERE v IS NOT NULL ORDER BY v LOOP
  SELECT situacao INTO state FROM public.cargas_entrada WHERE id=cid FOR UPDATE;
  IF state<>'ativa' AND NOT (TG_OP='UPDATE' AND state IN ('cancelada','arquivada') AND (oldj->>'recebida')::boolean AND (newj->>'recebida')::boolean AND oldj->>'carga_entrada_id'=newj->>'carga_entrada_id' AND oldj->>'recebida_em' IS NOT DISTINCT FROM newj->>'recebida_em' AND oldj->>'recebida_por' IS NOT DISTINCT FROM newj->>'recebida_por') THEN RAISE EXCEPTION 'Carga de entrada inativa: recebimento e vínculos preservados para consulta'; END IF;
 END LOOP;
 FOR cid IN SELECT DISTINCT v FROM unnest(ARRAY[(oldj->>'carga_id')::uuid,(newj->>'carga_id')::uuid]) v WHERE v IS NOT NULL ORDER BY v LOOP
  SELECT situacao,status::text INTO state,load_status FROM public.cargas WHERE id=cid FOR UPDATE;
  -- Retorno: only inside retornar_nota_carga, which records the return row before releasing the note.
  retorno:=TG_OP='UPDATE' AND newj->>'status'='disponivel' AND current_setting('transmerida.retorno_nota',true)=oldj->>'id'
    AND EXISTS(SELECT 1 FROM public.carga_retornos r WHERE r.carga_id=cid AND r.nota_id=(oldj->>'id')::uuid);
  IF TG_OP='UPDATE' AND (oldj->>'carga_id')::uuid=cid AND newj->>'carga_id' IS NULL AND load_status IN ('em_rota','finalizada') AND NOT retorno THEN RAISE EXCEPTION 'Carga em rota ou finalizada: notas não podem ser removidas'; END IF;
  desfaz_cancelada:=TG_OP='UPDATE' AND state='cancelada' AND (oldj->>'carga_id')::uuid=cid AND newj->>'carga_id' IS NULL AND oldj->>'status' IN ('separacao','carregamento') AND newj->>'status'='disponivel' AND (newj-'carga_id'-'status'-'updated_at')=(oldj-'carga_id'-'status'-'updated_at');
  IF state<>'ativa' AND NOT desfaz_cancelada THEN RAISE EXCEPTION 'Carga de saída inativa: notas preservadas para consulta'; END IF;
 END LOOP;
 IF TG_OP='DELETE' THEN
  nid:=OLD.id;
  IF OLD.recebida_em IS NOT NULL OR (OLD.recebida AND OLD.carga_entrada_id IS NOT NULL) OR OLD.carga_id IS NOT NULL OR OLD.status::text NOT IN ('disponivel') OR EXISTS(SELECT 1 FROM public.entregas WHERE nota_id=nid) OR EXISTS(SELECT 1 FROM public.financeiro WHERE nota_fiscal_id=nid AND (NOT previsao OR comprovante_id IS NOT NULL OR entrega_id IS NOT NULL OR estado_frete IN ('conferido','pronto_faturamento','faturado'))) OR EXISTS(SELECT 1 FROM public.agendamentos WHERE nota_id=nid) OR EXISTS(SELECT 1 FROM public.ocorrencias WHERE nota_id=nid) OR EXISTS(SELECT 1 FROM public.historico WHERE entidade_id=nid AND acao NOT IN ('criada','criacao','importacao')) THEN RAISE EXCEPTION 'Nota com movimentação ou vínculos: exclusão bloqueada para preservar o histórico'; END IF;
  RETURN OLD;
 END IF;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.retornar_nota_carga(_carga uuid, _nota uuid, _motivo text DEFAULT '')
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE c public.cargas; n public.notas_fiscais; motivo text; restantes int; pendentes int; finalizou boolean:=false;
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_write(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 motivo:=btrim(coalesce(_motivo,''));
 SELECT * INTO c FROM public.cargas WHERE id=_carga FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Carga não encontrada'; END IF;
 IF c.situacao<>'ativa' OR c.status NOT IN ('em_rota','finalizada') THEN RAISE EXCEPTION 'Retorno só pode ser registrado em carga ativa que já saiu para rota'; END IF;
 SELECT * INTO n FROM public.notas_fiscais WHERE id=_nota FOR UPDATE;
 IF NOT FOUND OR n.carga_id IS DISTINCT FROM _carga THEN RAISE EXCEPTION 'A nota não pertence a esta carga'; END IF;
 IF n.status<>'em_rota' THEN RAISE EXCEPTION 'Somente nota em rota, ainda sem baixa, pode ser marcada como retorno'; END IF;
 IF EXISTS(SELECT 1 FROM public.entregas WHERE nota_id=_nota AND resultado='entregue') THEN RAISE EXCEPTION 'Retorno bloqueado: a nota já tem entrega registrada'; END IF;
 IF EXISTS(SELECT 1 FROM public.comprovantes WHERE (nota_id=_nota OR nota_envio_id=_nota) AND status IN ('pendente','aprovado')) THEN RAISE EXCEPTION 'Retorno bloqueado: existe canhoto enviado para esta nota. Revise o canhoto antes'; END IF;
 INSERT INTO public.carga_retornos(carga_id,nota_id,motivo,registrado_por,registrado_por_nome)
  VALUES(_carga,_nota,motivo,auth.uid(),(SELECT nome FROM public.profiles WHERE id=auth.uid()));
 PERFORM set_config('transmerida.retorno_nota',_nota::text,true);
 UPDATE public.notas_fiscais SET carga_id=NULL,status='disponivel' WHERE id=_nota;
 PERFORM set_config('transmerida.retorno_nota','',true);
 INSERT INTO public.historico(entidade,entidade_id,acao,descricao,user_id) VALUES
  ('nota',_nota,'retorno_carga','NF '||n.numero||' retornou da carga #'||c.numero||' sem entrega e voltou a ficar disponível.'||CASE WHEN motivo<>'' THEN ' Motivo: '||motivo ELSE '' END,auth.uid()),
  ('carga',_carga,'nota_retorno','NF '||n.numero||' registrada como retorno na carga #'||c.numero||'.'||CASE WHEN motivo<>'' THEN ' Motivo: '||motivo ELSE '' END,auth.uid());
 IF c.status='em_rota' THEN
  SELECT count(*), count(*) FILTER (WHERE x.status<>'entregue') INTO restantes, pendentes FROM public.notas_fiscais x WHERE x.carga_id=_carga;
  IF pendentes=0 THEN
   UPDATE public.cargas SET status='finalizada', data_finalizacao=coalesce(data_finalizacao,clock_timestamp()) WHERE id=_carga;
   INSERT INTO public.historico(entidade,entidade_id,acao,descricao,user_id)
    VALUES('carga',_carga,'finalizacao_automatica',format('Carga #%s finalizada automaticamente: %s nota(s) entregue(s) e as demais com retorno.',c.numero,restantes),auth.uid());
   finalizou:=true;
  END IF;
 END IF;
 RETURN jsonb_build_object('finalizada',finalizou);
END $function$;

REVOKE EXECUTE ON FUNCTION public.retornar_nota_carga(uuid,uuid,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.retornar_nota_carga(uuid,uuid,text) TO authenticated, service_role;