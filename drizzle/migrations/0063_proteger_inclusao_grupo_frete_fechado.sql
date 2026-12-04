CREATE OR REPLACE FUNCTION private.guard_freight_group_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE ids uuid[]; old_group uuid; old_id uuid;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.grupo_importacao IS NOT DISTINCT FROM OLD.grupo_importacao THEN RETURN NEW; END IF;
  old_group:=OLD.grupo_importacao; old_id:=OLD.id;
 ELSE
  IF NEW.grupo_importacao IS NULL THEN RETURN NEW; END IF;
 END IF;
 PERFORM 1 FROM cargas_entrada WHERE id=NEW.carga_entrada_id FOR UPDATE;
 SELECT array_agg(id ORDER BY id) INTO ids FROM notas_fiscais
 WHERE id=old_id OR grupo_importacao=old_group OR grupo_importacao=NEW.grupo_importacao;
 PERFORM 1 FROM financeiro WHERE nota_fiscal_id=ANY(ids) ORDER BY nota_fiscal_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM financeiro f WHERE f.nota_fiscal_id=ANY(ids)
 AND (f.estado_frete IN ('conferido','pronto_faturamento','faturado') OR EXISTS(SELECT 1 FROM cobranca_itens i WHERE i.financeiro_id=f.id AND i.ativo))) THEN
 RAISE EXCEPTION 'Agrupamento bloqueado: há frete conferido, faturado ou em cobrança entre as notas afetadas';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_freight_group_change() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_freight_group_insert BEFORE INSERT ON public.notas_fiscais FOR EACH ROW EXECUTE FUNCTION private.guard_freight_group_change();