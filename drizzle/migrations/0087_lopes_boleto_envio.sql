CREATE FUNCTION public.enviar_cobranca_lopes_boleto(_financeiros uuid[], _data date, _obs text, _boleto_numero text, _boleto_vencimento date) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cid uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF nullif(btrim(coalesce(_boleto_numero,'')),'') IS NULL OR length(btrim(_boleto_numero))>100 THEN RAISE EXCEPTION 'Informe o número do boleto (até 100 caracteres)'; END IF;
 IF _boleto_vencimento IS NULL THEN RAISE EXCEPTION 'Informe a data de vencimento do boleto'; END IF;
 cid:=public.enviar_cobranca_lopes(_financeiros,_data,_obs);
 UPDATE public.cobrancas SET boleto_numero=btrim(_boleto_numero),boleto_vencimento=_boleto_vencimento WHERE id=cid;
 INSERT INTO public.historico(entidade,entidade_id,acao,descricao,user_id) VALUES('cobranca',cid,'boleto',format('Boleto Lopes %s; vencimento %s',btrim(_boleto_numero),_boleto_vencimento),auth.uid());
 RETURN cid;
END $$;
REVOKE ALL ON FUNCTION public.enviar_cobranca_lopes_boleto(uuid[],date,text,text,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.enviar_cobranca_lopes_boleto(uuid[],date,text,text,date) TO authenticated;
CREATE FUNCTION public.tg_lopes_boleto_lock() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.fornecedores f WHERE f.id=OLD.fornecedor_id AND regexp_replace(coalesce(f.cnpj,''),'[^0-9]','','g')='74175159000183') AND (OLD.boleto_numero IS NOT NULL OR OLD.boleto_vencimento IS NOT NULL) AND (NEW.boleto_numero IS DISTINCT FROM OLD.boleto_numero OR NEW.boleto_vencimento IS DISTINCT FROM OLD.boleto_vencimento) THEN
 RAISE EXCEPTION 'O boleto e o vencimento enviados são imutáveis';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_lopes_boleto_lock() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER lopes_boleto_lock BEFORE UPDATE ON public.cobrancas FOR EACH ROW EXECUTE FUNCTION public.tg_lopes_boleto_lock();