CREATE FUNCTION public.enviar_cobranca_rancheiro(_financeiros uuid[],_data date,_obs text,_boleto_numero text,_boleto_vencimento date) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cid uuid; f record; found_count integer:=0;
BEGIN
 IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 IF coalesce(cardinality(_financeiros),0)=0 THEN RAISE EXCEPTION 'Selecione os romaneios'; END IF;
 IF nullif(btrim(coalesce(_boleto_numero,'')),'') IS NULL OR length(btrim(_boleto_numero))>100 THEN RAISE EXCEPTION 'Informe o número do boleto (até 100 caracteres)'; END IF;
 IF _boleto_vencimento IS NULL THEN RAISE EXCEPTION 'Informe a data de vencimento do boleto'; END IF;
 FOR f IN SELECT fi.id,fo.area_operacional FROM financeiro fi LEFT JOIN fornecedores fo ON fo.id=fi.fornecedor_id WHERE fi.id=ANY(_financeiros) ORDER BY fi.id FOR UPDATE OF fi LOOP
  IF f.area_operacional IS DISTINCT FROM 'rancheiro' THEN RAISE EXCEPTION 'Esta cobrança é exclusiva do Rancheiro'; END IF;
  found_count:=found_count+1;
 END LOOP;
 IF found_count <> cardinality(_financeiros) THEN RAISE EXCEPTION 'Há notas inexistentes ou repetidas na seleção'; END IF;
 cid:=public.enviar_cobranca(_financeiros,_data,_obs);
 UPDATE cobrancas SET boleto_numero=btrim(_boleto_numero),boleto_vencimento=_boleto_vencimento WHERE id=cid;
 INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('cobranca',cid,'boleto',format('Boleto Rancheiro %s; vencimento %s',btrim(_boleto_numero),_boleto_vencimento),auth.uid());
 RETURN cid;
END $$;
REVOKE ALL ON FUNCTION public.enviar_cobranca_rancheiro(uuid[],date,text,text,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.enviar_cobranca_rancheiro(uuid[],date,text,text,date) TO authenticated;
CREATE FUNCTION public.tg_rancheiro_boleto_lock() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM fornecedores WHERE id=OLD.fornecedor_id AND area_operacional='rancheiro') AND (OLD.boleto_numero IS NOT NULL OR OLD.boleto_vencimento IS NOT NULL) AND (NEW.boleto_numero IS DISTINCT FROM OLD.boleto_numero OR NEW.boleto_vencimento IS DISTINCT FROM OLD.boleto_vencimento) THEN RAISE EXCEPTION 'O boleto e o vencimento enviados são imutáveis'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_rancheiro_boleto_lock() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER rancheiro_boleto_lock BEFORE UPDATE ON public.cobrancas FOR EACH ROW EXECUTE FUNCTION public.tg_rancheiro_boleto_lock();
CREATE FUNCTION public.tg_rancheiro_boleto_required() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c record;
BEGIN
 SELECT cb.boleto_numero,cb.boleto_vencimento,fo.area_operacional INTO c FROM cobrancas cb JOIN fornecedores fo ON fo.id=cb.fornecedor_id WHERE cb.id=NEW.id;
 IF c.area_operacional='rancheiro' AND (nullif(btrim(coalesce(c.boleto_numero,'')),'') IS NULL OR length(btrim(c.boleto_numero))>100 OR c.boleto_vencimento IS NULL) THEN RAISE EXCEPTION 'Informe número e vencimento do boleto para o Rancheiro'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_rancheiro_boleto_required() FROM PUBLIC,anon,authenticated;
CREATE CONSTRAINT TRIGGER rancheiro_boleto_required AFTER INSERT ON public.cobrancas DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.tg_rancheiro_boleto_required();