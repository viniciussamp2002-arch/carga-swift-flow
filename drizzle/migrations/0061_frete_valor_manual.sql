ALTER TABLE public.financeiro ADD COLUMN valor_manual numeric;

CREATE TABLE public.frete_alteracoes_manuais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nota_id uuid NOT NULL REFERENCES public.notas_fiscais(id),
  financeiro_id uuid NOT NULL REFERENCES public.financeiro(id),
  valor_calculado numeric NOT NULL,
  valor_anterior numeric NOT NULL,
  valor_novo numeric NOT NULL,
  motivo text NOT NULL DEFAULT '',
  registrado_por uuid,
  registrado_por_nome text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX frete_alteracoes_manuais_nota_idx ON public.frete_alteracoes_manuais(nota_id, created_at DESC);

GRANT SELECT ON public.frete_alteracoes_manuais TO authenticated;
GRANT ALL ON public.frete_alteracoes_manuais TO service_role;
ALTER TABLE public.frete_alteracoes_manuais ENABLE ROW LEVEL SECURITY;
CREATE POLICY frete_alteracoes_manuais_read ON public.frete_alteracoes_manuais FOR SELECT TO authenticated USING (private.can_finance(auth.uid()));

CREATE OR REPLACE FUNCTION public.tg_manual_freight_value() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.valor_manual IS DISTINCT FROM OLD.valor_manual AND coalesce(current_setting('app.frete_manual', true), '') <> '1' THEN
    RAISE EXCEPTION 'O valor manual do frete só pode ser alterado pela consulta de frete';
  END IF;
  IF TG_OP = 'INSERT' AND NEW.valor_manual IS NOT NULL THEN
    RAISE EXCEPTION 'O valor manual do frete só pode ser alterado pela consulta de frete';
  END IF;
  IF NEW.valor_manual IS NOT NULL THEN NEW.valor_frete := NEW.valor_manual; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER manual_freight_value BEFORE INSERT OR UPDATE ON public.financeiro FOR EACH ROW EXECUTE FUNCTION public.tg_manual_freight_value();

CREATE OR REPLACE FUNCTION public.definir_frete_manual(_nota uuid, _valor numeric, _motivo text DEFAULT '')
RETURNS numeric LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE f financeiro; calc numeric; manual numeric; novo numeric; nome text; num text;
BEGIN
  IF auth.uid() IS NULL OR NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
  SELECT * INTO f FROM financeiro WHERE nota_fiscal_id=_nota FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Nota sem cálculo de frete'; END IF;
  SELECT total INTO calc FROM calculos_frete WHERE id=f.calculo_id;
  IF calc IS NULL THEN RAISE EXCEPTION 'Cálculo pendente: o valor só pode ser alterado depois que o frete for calculado'; END IF;
  IF f.estado_frete IN ('conferido','pronto_faturamento','faturado') THEN RAISE EXCEPTION 'Frete já conferido ou faturado: o valor não pode mais ser alterado'; END IF;
  IF EXISTS(SELECT 1 FROM cobranca_itens ci WHERE ci.ativo AND ci.financeiro_id=f.id) THEN RAISE EXCEPTION 'Frete já enviado para cobrança: o valor não pode mais ser alterado'; END IF;
  IF _valor IS NOT NULL AND _valor < 0 THEN RAISE EXCEPTION 'Informe um valor válido'; END IF;
  manual := round(_valor, 2);
  IF manual IS NOT NULL AND manual = round(calc, 2) THEN manual := NULL; END IF;
  novo := coalesce(manual, calc);
  IF manual IS NOT DISTINCT FROM f.valor_manual AND novo = f.valor_frete THEN RETURN novo; END IF;
  PERFORM set_config('app.frete_manual', '1', true);
  UPDATE financeiro SET valor_manual = manual, valor_frete = novo WHERE id = f.id;
  PERFORM set_config('app.frete_manual', '', true);
  SELECT coalesce(p.nome, p.email) INTO nome FROM profiles p WHERE p.id = auth.uid();
  SELECT numero INTO num FROM notas_fiscais WHERE id = _nota;
  INSERT INTO frete_alteracoes_manuais(nota_id, financeiro_id, valor_calculado, valor_anterior, valor_novo, motivo, registrado_por, registrado_por_nome)
    VALUES(_nota, f.id, calc, f.valor_frete, novo, coalesce(trim(_motivo), ''), auth.uid(), nome);
  INSERT INTO historico(entidade, entidade_id, acao, descricao, user_id)
    VALUES('nota', _nota, 'frete_alterado_manual', format('Frete da NF %s alterado manualmente de %s para %s (calculado pelo sistema: %s)%s', num, f.valor_frete, novo, calc, CASE WHEN coalesce(trim(_motivo), '') <> '' THEN ' — ' || trim(_motivo) ELSE '' END), auth.uid());
  RETURN novo;
END $$;

REVOKE EXECUTE ON FUNCTION public.definir_frete_manual(uuid, numeric, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.definir_frete_manual(uuid, numeric, text) TO authenticated, service_role;