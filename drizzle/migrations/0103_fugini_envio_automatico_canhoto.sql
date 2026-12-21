CREATE OR REPLACE FUNCTION private.enviar_fugini_automaticamente(_nota uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n notas_fiscais; f financeiro; cid uuid; nome text; forn_nome text;
BEGIN
 SELECT * INTO n FROM notas_fiscais WHERE id=_nota FOR UPDATE;
 IF NOT FOUND OR regexp_replace(coalesce(n.cnpj_emissor,''),'\D','','g') NOT LIKE '00588458%' OR n.status<>'entregue' OR NOT n.recebida THEN RETURN; END IF;
 SELECT * INTO f FROM financeiro WHERE nota_fiscal_id=_nota FOR UPDATE;
 IF NOT FOUND OR f.previsao OR NOT EXISTS(SELECT 1 FROM calculos_frete WHERE id=f.calculo_id AND total IS NOT NULL) THEN RETURN; END IF;
 IF NOT EXISTS(SELECT 1 FROM comprovantes WHERE id=f.comprovante_id AND nota_id=n.id AND status='aprovado' AND tipo_documento='canhoto') AND NOT EXISTS(SELECT 1 FROM entregas WHERE id=f.entrega_id AND nota_id=n.id AND resultado='entregue' AND confirmada_escritorio) THEN RETURN; END IF;
 IF EXISTS(SELECT 1 FROM cobranca_itens WHERE financeiro_id=f.id AND ativo) OR EXISTS(SELECT 1 FROM cobranca_itens i JOIN cobrancas c ON c.id=i.cobranca_id WHERE i.financeiro_id=f.id AND c.extras->>'origem'='fugini_automatica') THEN RETURN; END IF;
 IF EXISTS(SELECT 1 FROM devolucoes d JOIN fornecedores fo ON fo.id=f.fornecedor_id WHERE d.nota_origem_id=n.id AND fo.desconta_devolucao_frete AND (d.peso_devolvido IS NULL OR d.documental='pendente')) THEN RETURN; END IF;
 SELECT coalesce(p.nome,p.email) INTO nome FROM profiles p WHERE p.id=auth.uid();
 SELECT fo.nome INTO forn_nome FROM fornecedores fo WHERE fo.id=f.fornecedor_id;
 INSERT INTO cobrancas(fornecedor_id,fornecedor_nome,enviada_em,valor_total,observacao,created_by,created_by_nome,extras)
 VALUES(f.fornecedor_id,coalesce(forn_nome,n.fornecedor,'Fugini'),coalesce(f.data_entrega,(now() AT TIME ZONE 'America/Fortaleza')::date),round(f.valor_frete,2),'Envio automático após baixa confirmada da entrega',auth.uid(),nome,jsonb_build_object('origem','fugini_automatica')) RETURNING id INTO cid;
 INSERT INTO cobranca_itens(cobranca_id,financeiro_id,nota_id,valor) VALUES(cid,f.id,n.id,f.valor_frete);
 INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('cobranca',cid,'enviada','Fugini: envio automático após baixa confirmada da entrega',auth.uid());
END $$;
REVOKE ALL ON FUNCTION private.enviar_fugini_automaticamente(uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.tg_fugini_envio_automatico() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_TABLE_NAME='financeiro' THEN PERFORM private.enviar_fugini_automaticamente(NEW.nota_fiscal_id); ELSE PERFORM private.enviar_fugini_automaticamente(NEW.id); END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_fugini_envio_automatico() FROM PUBLIC,anon,authenticated;
CREATE CONSTRAINT TRIGGER fugini_envio_financeiro AFTER INSERT OR UPDATE ON financeiro DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.tg_fugini_envio_automatico();
CREATE CONSTRAINT TRIGGER fugini_envio_nota AFTER UPDATE ON notas_fiscais DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.status='entregue') EXECUTE FUNCTION public.tg_fugini_envio_automatico();
DO $$ DECLARE r record; BEGIN FOR r IN SELECT n.id FROM notas_fiscais n WHERE regexp_replace(coalesce(n.cnpj_emissor,''),'\D','','g') LIKE '00588458%' AND n.status='entregue' AND n.recebida ORDER BY n.id LOOP PERFORM private.enviar_fugini_automaticamente(r.id); END LOOP; END $$;