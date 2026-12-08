CREATE OR REPLACE FUNCTION public.tg_finalize_delivered_load()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  load_id uuid;
  load_number integer;
  total_notes integer;
  delivered_notes integer;
BEGIN
  IF NEW.carga_id IS NULL OR NEW.status <> 'entregue' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status = 'entregue' AND OLD.carga_id IS NOT DISTINCT FROM NEW.carga_id THEN
    RETURN NEW;
  END IF;

  load_id := NEW.carga_id;
  SELECT c.numero INTO load_number
  FROM public.cargas c
  WHERE c.id = load_id
    AND c.situacao = 'ativa'
    AND c.status = 'em_rota'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  SELECT count(*), count(*) FILTER (WHERE n.status = 'entregue')
  INTO total_notes, delivered_notes
  FROM public.notas_fiscais n
  WHERE n.carga_id = load_id;

  IF total_notes > 0 AND delivered_notes = total_notes THEN
    UPDATE public.cargas
    SET status = 'finalizada',
        data_finalizacao = coalesce(data_finalizacao, clock_timestamp())
    WHERE id = load_id;

    INSERT INTO public.historico(entidade, entidade_id, acao, descricao, user_id)
    VALUES (
      'carga',
      load_id,
      'finalizacao_automatica',
      format('Carga #%s finalizada automaticamente: %s de %s notas entregues.', load_number, delivered_notes, total_notes),
      auth.uid()
    );
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_finalize_delivered_load() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER finalize_delivered_load
AFTER UPDATE OF status, carga_id ON public.notas_fiscais
FOR EACH ROW
EXECUTE FUNCTION public.tg_finalize_delivered_load();

WITH completed AS (
  SELECT c.id, c.numero, count(n.id) AS total_notes
  FROM public.cargas c
  JOIN public.notas_fiscais n ON n.carga_id = c.id
  WHERE c.situacao = 'ativa'
    AND c.status = 'em_rota'
  GROUP BY c.id, c.numero
  HAVING count(n.id) > 0
    AND count(*) FILTER (WHERE n.status = 'entregue') = count(n.id)
), finalized AS (
  UPDATE public.cargas c
  SET status = 'finalizada', data_finalizacao = coalesce(c.data_finalizacao, clock_timestamp())
  FROM completed x
  WHERE c.id = x.id
  RETURNING c.id, c.numero
)
INSERT INTO public.historico(entidade, entidade_id, acao, descricao, user_id)
SELECT 'carga', f.id, 'finalizacao_automatica',
       format('Carga #%s finalizada automaticamente: todas as notas entregues.', f.numero),
       auth.uid()
FROM finalized f;

COMMENT ON FUNCTION public.tg_finalize_delivered_load() IS 'Finaliza uma carga ativa em rota somente quando todas as suas notas fiscais estão entregues; registra data e histórico sem alterar as notas.';