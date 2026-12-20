
-- Recusa na entrega e refatura: a nota recusada sai da carga como registro em carga_retornos (tipo 'recusa'),
-- fica com status 'devolvida' e pode aguardar refatura; as notas novas ficam ligadas à original em nota_refaturas.
ALTER TABLE public.carga_retornos ADD COLUMN tipo text NOT NULL DEFAULT 'retorno' CHECK (tipo IN ('retorno','recusa'));
ALTER TABLE public.carga_retornos ADD COLUMN anexo_path text;
ALTER TABLE public.notas_fiscais ADD COLUMN refatura text CHECK (refatura IN ('aguardando','refaturada'));
CREATE INDEX notas_fiscais_refatura_idx ON public.notas_fiscais(refatura) WHERE refatura IS NOT NULL;

CREATE TABLE public.nota_refaturas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nota_origem_id uuid NOT NULL REFERENCES public.notas_fiscais(id),
  nota_nova_id uuid NOT NULL UNIQUE REFERENCES public.notas_fiscais(id),
  criada_agora boolean NOT NULL DEFAULT true,
  registrado_por uuid,
  registrado_por_nome text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (nota_origem_id<>nota_nova_id)
);
CREATE INDEX nota_refaturas_origem_idx ON public.nota_refaturas(nota_origem_id);
GRANT SELECT ON public.nota_refaturas TO authenticated;
GRANT ALL ON public.nota_refaturas TO service_role;
ALTER TABLE public.nota_refaturas ENABLE ROW LEVEL SECURITY;
CREATE POLICY nota_refaturas_read ON public.nota_refaturas FOR SELECT TO authenticated USING ((SELECT private.can_write(auth.uid())) OR (SELECT private.can_finance(auth.uid())));

CREATE OR REPLACE FUNCTION public.tg_note_load_preservation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE nid uuid; cid uuid; state text; load_status text; oldj jsonb; newj jsonb; desfaz_cancelada boolean; retorno boolean; autorizada boolean;
BEGIN
 IF TG_OP<>'INSERT' THEN oldj:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN newj:=to_jsonb(NEW); END IF;
 FOR cid IN SELECT DISTINCT v FROM unnest(ARRAY[(oldj->>'carga_entrada_id')::uuid,(newj->>'carga_entrada_id')::uuid]) v WHERE v IS NOT NULL ORDER BY v LOOP
  SELECT situacao INTO state FROM public.cargas_entrada WHERE id=cid FOR UPDATE;
  IF state<>'ativa' AND NOT (TG_OP='UPDATE' AND state IN ('cancelada','arquivada') AND (oldj->>'recebida')::boolean AND (newj->>'recebida')::boolean AND oldj->>'carga_entrada_id'=newj->>'carga_entrada_id' AND oldj->>'recebida_em' IS NOT DISTINCT FROM newj->>'recebida_em' AND oldj->>'recebida_por' IS NOT DISTINCT FROM newj->>'recebida_por') THEN RAISE EXCEPTION 'Carga de entrada inativa: recebimento e vínculos preservados para consulta'; END IF;
 END LOOP;
 FOR cid IN SELECT DISTINCT v FROM unnest(ARRAY[(oldj->>'carga_id')::uuid,(newj->>'carga_id')::uuid]) v WHERE v IS NOT NULL ORDER BY v LOOP
  SELECT situacao,status::text INTO state,load_status FROM public.cargas WHERE id=cid FOR UPDATE;
  -- Retorno/recusa: only inside retornar_nota_carga or recusar_nota_carga, which records the return row before releasing the note.
  retorno:=TG_OP='UPDATE' AND newj->>'status' IN ('disponivel','devolvida') AND current_setting('transmerida.retorno_nota',true)=oldj->>'id'
    AND EXISTS(SELECT 1 FROM public.carga_retornos r WHERE r.carga_id=cid AND r.nota_id=(oldj->>'id')::uuid);
  IF TG_OP='UPDATE' AND (oldj->>'carga_id')::uuid=cid AND newj->>'carga_id' IS NULL AND load_status IN ('em_rota','finalizada') AND NOT retorno THEN RAISE EXCEPTION 'Carga em rota ou finalizada: notas não podem ser removidas'; END IF;
  desfaz_cancelada:=TG_OP='UPDATE' AND state='cancelada' AND (oldj->>'carga_id')::uuid=cid AND newj->>'carga_id' IS NULL AND oldj->>'status' IN ('separacao','carregamento') AND newj->>'status'='disponivel' AND (newj-'carga_id'-'status'-'updated_at')=(oldj-'carga_id'-'status'-'updated_at');
  IF state<>'ativa' AND NOT desfaz_cancelada THEN RAISE EXCEPTION 'Carga de saída inativa: notas preservadas para consulta'; END IF;
 END LOOP;
 IF TG_OP='DELETE' THEN
  nid:=OLD.id;
  -- Office deletion of a received note: only inside excluir_notas_entrada; downstream movement still blocks.
  autorizada:=coalesce(current_setting('transmerida.exclusao_nota_entrada',true)=nid::text,false);
  IF OLD.carga_id IS NOT NULL OR OLD.status::text NOT IN ('disponivel') OR EXISTS(SELECT 1 FROM public.entregas WHERE nota_id=nid) OR EXISTS(SELECT 1 FROM public.financeiro WHERE nota_fiscal_id=nid AND (NOT previsao OR comprovante_id IS NOT NULL OR entrega_id IS NOT NULL OR estado_frete IN ('conferido','pronto_faturamento','faturado'))) OR EXISTS(SELECT 1 FROM public.ocorrencias WHERE nota_id=nid)
   OR (NOT autorizada AND (OLD.recebida_em IS NOT NULL OR (OLD.recebida AND OLD.carga_entrada_id IS NOT NULL) OR EXISTS(SELECT 1 FROM public.agendamentos WHERE nota_id=nid) OR EXISTS(SELECT 1 FROM public.historico WHERE entidade_id=nid AND acao NOT IN ('criada','criacao','importacao'))))
  THEN RAISE EXCEPTION 'Nota com movimentação ou vínculos: exclusão bloqueada para preservar o histórico'; END IF;
  RETURN OLD;
 END IF;
 RETURN NEW;
END $function$;

-- A refused note is frozen: it only moves again through the refusal RPCs.
CREATE FUNCTION public.tg_nota_recusada_guard() RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
 IF OLD.status='devolvida' AND (NEW.status<>'devolvida' OR NEW.carga_id IS NOT NULL OR NEW.planejamento_id IS NOT NULL)
   AND coalesce(current_setting('transmerida.recusa_nota',true),'')<>OLD.id::text THEN
  RAISE EXCEPTION 'NF % foi recusada na entrega: registre a refatura ou desfaça a recusa antes de movimentá-la', OLD.numero;
 END IF;
 IF NEW.status<>'devolvida' THEN NEW.refatura:=NULL; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER nota_recusada_guard BEFORE UPDATE ON public.notas_fiscais FOR EACH ROW EXECUTE FUNCTION public.tg_nota_recusada_guard();

CREATE FUNCTION public.recusar_nota_carga(_nota uuid, _motivo text, _obs text DEFAULT '', _refatura boolean DEFAULT false, _path text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE c public.cargas; n public.notas_fiscais; cid uuid; motivo text:=btrim(coalesce(_motivo,'')); obs text:=btrim(coalesce(_obs,'')); caminho text:=nullif(btrim(coalesce(_path,'')),''); restantes int; pendentes int; finalizou boolean:=false; txt text;
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_write(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF motivo='' THEN RAISE EXCEPTION 'Informe o motivo da recusa'; END IF;
 IF caminho IS NOT NULL AND NOT private.office_file_ok(caminho) THEN RAISE EXCEPTION 'Arquivo não encontrado no armazenamento; recusa não registrada'; END IF;
 SELECT carga_id INTO cid FROM public.notas_fiscais WHERE id=_nota;
 IF NOT FOUND THEN RAISE EXCEPTION 'Nota não encontrada'; END IF;
 IF cid IS NULL THEN RAISE EXCEPTION 'Recusa só pode ser registrada em nota de carga que já saiu para rota'; END IF;
 SELECT * INTO c FROM public.cargas WHERE id=cid FOR UPDATE;
 IF NOT FOUND OR c.situacao<>'ativa' OR c.status NOT IN ('em_rota','finalizada') THEN RAISE EXCEPTION 'Recusa só pode ser registrada em carga ativa que já saiu para rota'; END IF;
 SELECT * INTO n FROM public.notas_fiscais WHERE id=_nota FOR UPDATE;
 IF n.carga_id IS DISTINCT FROM cid THEN RAISE EXCEPTION 'A nota mudou de carga; atualize a tela'; END IF;
 IF n.status<>'em_rota' THEN RAISE EXCEPTION 'Somente nota em rota, ainda sem baixa, pode ser marcada como recusada'; END IF;
 IF EXISTS(SELECT 1 FROM public.entregas WHERE nota_id=_nota AND resultado='entregue') THEN RAISE EXCEPTION 'Recusa bloqueada: a nota já tem entrega registrada'; END IF;
 IF EXISTS(SELECT 1 FROM public.comprovantes WHERE (nota_id=_nota OR nota_envio_id=_nota) AND tipo_documento='canhoto' AND status IN ('pendente','aprovado')) THEN RAISE EXCEPTION 'Recusa bloqueada: existe canhoto enviado para esta nota. Revise o canhoto antes'; END IF;
 txt:=motivo||CASE WHEN obs<>'' THEN ' — '||obs ELSE '' END;
 INSERT INTO public.carga_retornos(carga_id,nota_id,motivo,tipo,anexo_path,registrado_por,registrado_por_nome)
  VALUES(cid,_nota,left(txt,1000),'recusa',caminho,auth.uid(),(SELECT nome FROM public.profiles WHERE id=auth.uid()));
 PERFORM set_config('transmerida.retorno_nota',_nota::text,true);
 UPDATE public.notas_fiscais SET carga_id=NULL,status='devolvida',refatura=CASE WHEN _refatura THEN 'aguardando' END WHERE id=_nota;
 PERFORM set_config('transmerida.retorno_nota','',true);
 INSERT INTO public.historico(entidade,entidade_id,acao,descricao,user_id) VALUES
  ('nota',_nota,'recusa_entrega','NF '||n.numero||' recusada na entrega da carga #'||c.numero||' e voltou para a transportadora'||CASE WHEN _refatura THEN '; aguardando refatura' ELSE '' END||'. Motivo: '||txt,auth.uid()),
  ('carga',cid,'nota_recusada','NF '||n.numero||' registrada como recusada na carga #'||c.numero||'. Motivo: '||txt,auth.uid());
 IF c.status='em_rota' THEN
  SELECT count(*), count(*) FILTER (WHERE x.status<>'entregue') INTO restantes, pendentes FROM public.notas_fiscais x WHERE x.carga_id=cid;
  IF pendentes=0 THEN
   UPDATE public.cargas SET status='finalizada', data_finalizacao=coalesce(data_finalizacao,clock_timestamp()) WHERE id=cid;
   INSERT INTO public.historico(entidade,entidade_id,acao,descricao,user_id)
    VALUES('carga',cid,'finalizacao_automatica',format('Carga #%s finalizada automaticamente: %s nota(s) entregue(s) e as demais com retorno ou recusa.',c.numero,restantes),auth.uid());
   finalizou:=true;
  END IF;
 END IF;
 RETURN jsonb_build_object('finalizada',finalizou,'carga',c.numero);
END $$;

CREATE FUNCTION public.definir_refatura_nota(_nota uuid, _aguardando boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE n public.notas_fiscais;
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_write(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 SELECT * INTO n FROM public.notas_fiscais WHERE id=_nota FOR UPDATE;
 IF NOT FOUND OR n.status<>'devolvida' THEN RAISE EXCEPTION 'Somente nota recusada pode aguardar refatura'; END IF;
 IF n.refatura='refaturada' THEN RAISE EXCEPTION 'Esta nota já foi refaturada'; END IF;
 IF (n.refatura IS NOT DISTINCT FROM 'aguardando')=coalesce(_aguardando,false) THEN RETURN; END IF;
 UPDATE public.notas_fiscais SET refatura=CASE WHEN _aguardando THEN 'aguardando' END WHERE id=_nota;
 INSERT INTO public.historico(entidade,entidade_id,acao,descricao,user_id)
  VALUES('nota',_nota,'refatura_situacao','NF '||n.numero||CASE WHEN _aguardando THEN ' marcada como aguardando refatura.' ELSE ' deixou de aguardar refatura.' END,auth.uid());
END $$;

CREATE FUNCTION public.desfazer_recusa_nota(_nota uuid, _motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE n public.notas_fiscais; motivo text:=btrim(coalesce(_motivo,''));
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_write(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF motivo='' THEN RAISE EXCEPTION 'Informe o motivo'; END IF;
 SELECT * INTO n FROM public.notas_fiscais WHERE id=_nota FOR UPDATE;
 IF NOT FOUND OR n.status<>'devolvida' THEN RAISE EXCEPTION 'Esta nota não está recusada'; END IF;
 IF EXISTS(SELECT 1 FROM public.nota_refaturas WHERE nota_origem_id=_nota) THEN RAISE EXCEPTION 'Esta nota já foi refaturada; a recusa não pode ser desfeita'; END IF;
 PERFORM set_config('transmerida.recusa_nota',_nota::text,true);
 UPDATE public.notas_fiscais SET status='disponivel',refatura=NULL WHERE id=_nota;
 PERFORM set_config('transmerida.recusa_nota','',true);
 INSERT INTO public.historico(entidade,entidade_id,acao,descricao,user_id)
  VALUES('nota',_nota,'recusa_desfeita','Recusa da NF '||n.numero||' desfeita; a nota voltou a ficar disponível para nova entrega. Motivo: '||motivo,auth.uid());
END $$;

CREATE FUNCTION public.refaturar_nota(_nota uuid, _novas jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE o public.notas_fiscais; e public.notas_fiscais; x jsonb; nid uuid; k int:=0; resp text; num text; chave text; cid text; nums text[]:='{}'; ids uuid[]:='{}'; nova boolean; cli text; cidade text;
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_write(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(_novas) IS DISTINCT FROM 'array' OR jsonb_array_length(_novas)=0 THEN RAISE EXCEPTION 'Informe ao menos uma nota da refatura'; END IF;
 IF jsonb_array_length(_novas)>20 THEN RAISE EXCEPTION 'Informe no máximo 20 notas por vez'; END IF;
 SELECT * INTO o FROM public.notas_fiscais WHERE id=_nota FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Nota não encontrada'; END IF;
 IF o.status<>'devolvida' THEN RAISE EXCEPTION 'Somente nota recusada ou aguardando refatura pode ser refaturada'; END IF;
 SELECT nome INTO resp FROM public.profiles WHERE id=auth.uid();
 FOR x IN SELECT value FROM jsonb_array_elements(_novas) LOOP
  k:=k+1;
  IF nullif(x->>'id','') IS NOT NULL THEN
   nid:=(x->>'id')::uuid; nova:=false;
   IF nid=_nota THEN RAISE EXCEPTION 'A nota da refatura deve ser diferente da nota original'; END IF;
   SELECT * INTO e FROM public.notas_fiscais WHERE id=nid FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Nota % da refatura não encontrada', k; END IF;
   IF e.status='devolvida' THEN RAISE EXCEPTION 'NF % está recusada e não pode ser usada como refatura', e.numero; END IF;
   IF EXISTS(SELECT 1 FROM public.nota_refaturas WHERE nota_nova_id=nid) THEN RAISE EXCEPTION 'NF % já está ligada a uma refatura', e.numero; END IF;
   num:=e.numero; cli:=e.cliente; cidade:=e.cidade;
  ELSE
   nova:=true;
   num:=btrim(coalesce(x->>'numero',''));
   IF num='' THEN RAISE EXCEPTION 'Nota %: informe o número da nova nota', k; END IF;
   IF num=o.numero THEN RAISE EXCEPTION 'Nota %: o número da refatura deve ser diferente do número da nota original', k; END IF;
   cli:=btrim(coalesce(x->>'cliente',''));
   IF cli='' THEN RAISE EXCEPTION 'Nota %: informe o cliente', k; END IF;
   cidade:=btrim(coalesce(x->>'cidade',''));
   chave:=nullif(regexp_replace(coalesce(x->>'chave_nfe',''),'\D','','g'),'');
   IF chave IS NOT NULL AND length(chave)<>44 THEN RAISE EXCEPTION 'Nota %: a chave de acesso deve ter 44 números', k; END IF;
   cid:=nullif(regexp_replace(coalesce(x->>'cnpj_destinatario',''),'\D','','g'),'');
   IF coalesce(nullif(x->>'peso','')::numeric,0)<0 OR coalesce(nullif(x->>'valor','')::numeric,0)<0 OR coalesce(nullif(x->>'volumes','')::numeric,0)<0 THEN RAISE EXCEPTION 'Nota %: peso, valor e volumes não podem ser negativos', k; END IF;
   INSERT INTO public.notas_fiscais(numero,serie,chave_nfe,fornecedor,cnpj_emissor,cliente,cnpj_destinatario,cidade,uf,regiao,peso,valor,volumes,origem,status,recebida,recebida_em,recebida_por,recebida_por_nome,observacoes,created_by)
   VALUES(num,nullif(btrim(coalesce(x->>'serie','')),''),chave,o.fornecedor,o.cnpj_emissor,cli,cid,cidade,nullif(upper(btrim(coalesce(x->>'uf',''))),''),CASE WHEN lower(cidade)=lower(o.cidade) THEN o.regiao END,
    coalesce(nullif(x->>'peso','')::numeric,0),coalesce(nullif(x->>'valor','')::numeric,0),coalesce(nullif(x->>'volumes','')::numeric,0)::int,'refatura','disponivel',true,now(),auth.uid(),resp,'Refatura da NF '||o.numero,auth.uid())
   RETURNING id INTO nid;
  END IF;
  INSERT INTO public.nota_refaturas(nota_origem_id,nota_nova_id,criada_agora,registrado_por,registrado_por_nome) VALUES(_nota,nid,nova,auth.uid(),resp);
  INSERT INTO public.historico(entidade,entidade_id,acao,descricao,user_id)
   VALUES('nota',nid,'refatura_origem','NF '||num||' é refatura da NF '||o.numero||' (cliente original: '||o.cliente||', '||o.cidade||').',auth.uid());
  nums:=nums||(num||' ('||cli||CASE WHEN cidade<>'' THEN ', '||cidade ELSE '' END||')'); ids:=ids||nid;
 END LOOP;
 UPDATE public.notas_fiscais SET refatura='refaturada' WHERE id=_nota;
 INSERT INTO public.historico(entidade,entidade_id,acao,descricao,user_id)
  VALUES('nota',_nota,'refatura','NF '||o.numero||' refaturada em '||array_length(nums,1)||' nota(s): NF '||array_to_string(nums,'; NF ')||'.',auth.uid());
 RETURN jsonb_build_object('notas',to_jsonb(ids));
END $$;

REVOKE EXECUTE ON FUNCTION public.recusar_nota_carga(uuid,text,text,boolean,text), public.definir_refatura_nota(uuid,boolean), public.desfazer_recusa_nota(uuid,text), public.refaturar_nota(uuid,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.recusar_nota_carga(uuid,text,text,boolean,text), public.definir_refatura_nota(uuid,boolean), public.desfazer_recusa_nota(uuid,text), public.refaturar_nota(uuid,jsonb) TO authenticated, service_role;
