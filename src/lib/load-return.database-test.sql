-- Manual check for retornar_nota_carga. Run as a privileged session; the final RAISE rolls everything back.
-- Replace the ids with an active en-route load, one of its undelivered notes and one delivered note.
DO $$
DECLARE uid uuid; r jsonb; carga uuid := '45b9c87a-02a3-4ac6-a4d4-0de3b47a6a6e'; pendente uuid := '14f0b725-d9d1-4e37-88d9-8c1583bc4d82'; entregue uuid := '0ab3f370-df57-441b-9418-0eae48b0dbf6'; direto boolean := false; baixada boolean := false; st text; cid uuid;
BEGIN
  SELECT user_id INTO uid FROM public.user_roles WHERE role::text='administrador' LIMIT 1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role','authenticated')::text, true);
  BEGIN UPDATE public.notas_fiscais SET carga_id=NULL, status='disponivel' WHERE id=pendente; EXCEPTION WHEN OTHERS THEN direto := true; END;
  BEGIN PERFORM public.retornar_nota_carga(carga, entregue, 'x'); EXCEPTION WHEN OTHERS THEN baixada := true; END;
  r := public.retornar_nota_carga(carga, pendente, 'Agendamento expirou');
  SELECT status::text, carga_id INTO st, cid FROM public.notas_fiscais WHERE id=pendente;
  IF NOT direto OR NOT baixada OR st<>'disponivel' OR cid IS NOT NULL OR NOT EXISTS(SELECT 1 FROM public.carga_retornos WHERE carga_id=carga AND nota_id=pendente) THEN RAISE EXCEPTION 'FALHOU direto=% baixada=% nota=%/%', direto, baixada, st, cid; END IF;
  RAISE EXCEPTION 'TESTE_OK (desfeito) %', r;
END $$;
