CREATE OR REPLACE FUNCTION public.tg_nota_recusada_guard() RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
 -- Only a change is blocked, so a row that already carried a load link can still be edited and refaturada.
 IF OLD.status='devolvida' AND (NEW.status<>'devolvida' OR (NEW.carga_id IS NOT NULL AND NEW.carga_id IS DISTINCT FROM OLD.carga_id) OR (NEW.planejamento_id IS NOT NULL AND NEW.planejamento_id IS DISTINCT FROM OLD.planejamento_id))
   AND coalesce(current_setting('transmerida.recusa_nota',true),'')<>OLD.id::text THEN
  RAISE EXCEPTION 'NF % foi recusada na entrega: registre a refatura ou desfaça a recusa antes de movimentá-la', OLD.numero;
 END IF;
 IF NEW.status<>'devolvida' THEN NEW.refatura:=NULL; END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.refaturar_nota(_nota uuid, _novas jsonb)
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
   -- A typed invoice must be new for this supplier; one already in the system is linked by id instead, never duplicated.
   IF EXISTS(SELECT 1 FROM public.notas_fiscais d WHERE d.id<>_nota AND d.status<>'devolvida'
     AND (d.cnpj_emissor IS NOT DISTINCT FROM o.cnpj_emissor OR d.fornecedor=o.fornecedor)
     AND (d.numero=num OR (regexp_replace(num,'\D','','g')<>'' AND ltrim(regexp_replace(d.numero,'\D','','g'),'0')=ltrim(regexp_replace(num,'\D','','g'),'0')))) THEN
    RAISE EXCEPTION 'Nota %: a NF % deste fornecedor já está cadastrada no sistema. Informe o número de novo para ligá-la à refatura, sem cadastrar outra vez', k, num;
   END IF;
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

