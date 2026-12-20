-- Privileged test runner; every write rolls back in the subtransaction (ends with ROLLBACK_OK).
DO $test$
DECLARE uid uuid; drv uuid; v1 uuid; v2 uuid; t1 uuid; t2 uuid; f1 uuid; sit text; pos text; n int; rejected boolean; me text := current_user;
BEGIN
 SELECT user_id INTO uid FROM public.user_roles r JOIN public.profiles p ON p.id=r.user_id WHERE r.role='administrador' AND p.status_acesso='ativo' LIMIT 1;
 SELECT r.user_id INTO drv FROM public.user_roles r WHERE r.role IN ('motorista','consulta') AND NOT EXISTS(SELECT 1 FROM public.user_roles x WHERE x.user_id=r.user_id AND x.role IN ('administrador','operacional')) LIMIT 1;
 SELECT id INTO v1 FROM public.veiculos ORDER BY placa LIMIT 1;
 SELECT id INTO v2 FROM public.veiculos ORDER BY placa OFFSET 1 LIMIT 1;
 IF uid IS NULL OR drv IS NULL OR v1 IS NULL OR v2 IS NULL THEN RAISE EXCEPTION 'Admin, non-office user and two vehicles required'; END IF;
 BEGIN
   PERFORM set_config('request.jwt.claim.sub',uid::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
   -- A new tire always starts in stock, whatever the browser sends.
   INSERT INTO public.frota_pneus(numero_fogo,situacao,veiculo_id,posicao) VALUES('TESTE-0001','em_uso',v1,'Estepe') RETURNING id,situacao INTO t1,sit;
   IF sit<>'estoque' THEN RAISE EXCEPTION 'New tire not in stock'; END IF;
   INSERT INTO public.frota_pneus(numero_fogo) VALUES('TESTE-0002') RETURNING id INTO t2;
   -- The place of a tire cannot be edited directly.
   rejected:=false;
   BEGIN UPDATE public.frota_pneus SET situacao='em_uso',veiculo_id=v1,posicao='Estepe' WHERE id=t1; EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%movimentação%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Direct position edit accepted'; END IF;
   UPDATE public.frota_pneus SET marca='Marca' WHERE id=t1;
   -- Installing needs vehicle and position.
   rejected:=false;
   BEGIN INSERT INTO public.frota_pneu_movimentos(pneu_id,tipo) VALUES(t1,'instalacao'); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%veículo e a posição%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Install without vehicle accepted'; END IF;
   INSERT INTO public.frota_pneu_movimentos(pneu_id,tipo,veiculo_id,posicao,km) VALUES(t1,'instalacao',v1,'Dianteiro esquerdo',1000);
   SELECT situacao,posicao INTO sit,pos FROM public.frota_pneus WHERE id=t1;
   IF sit<>'em_uso' OR pos<>'Dianteiro esquerdo' THEN RAISE EXCEPTION 'Install did not place the tire'; END IF;
   -- One tire per position; a tire in use is removed before another install.
   rejected:=false;
   BEGIN INSERT INTO public.frota_pneu_movimentos(pneu_id,tipo,veiculo_id,posicao) VALUES(t2,'instalacao',v1,'Dianteiro esquerdo'); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%nessa posição%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Two tires in one position'; END IF;
   rejected:=false;
   BEGIN INSERT INTO public.frota_pneu_movimentos(pneu_id,tipo,veiculo_id,posicao) VALUES(t1,'instalacao',v2,'Estepe'); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%em estoque%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Tire in use installed again'; END IF;
   -- Removal returns it to stock and the history keeps where it came from.
   INSERT INTO public.frota_pneu_movimentos(pneu_id,tipo) VALUES(t1,'remocao');
   IF (SELECT situacao FROM public.frota_pneus WHERE id=t1)<>'estoque' OR (SELECT veiculo_id FROM public.frota_pneus WHERE id=t1) IS NOT NULL THEN RAISE EXCEPTION 'Removal did not return to stock'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.frota_pneu_movimentos WHERE pneu_id=t1 AND tipo='remocao' AND veiculo_id=v1 AND posicao='Dianteiro esquerdo' AND created_by=uid) THEN RAISE EXCEPTION 'Removal history lost its origin'; END IF;
   -- Retreading counts once, on return; a discarded tire stops moving.
   INSERT INTO public.frota_pneu_movimentos(pneu_id,tipo) VALUES(t1,'recapagem');
   INSERT INTO public.frota_pneu_movimentos(pneu_id,tipo) VALUES(t1,'retorno_recapagem');
   IF (SELECT recapagens FROM public.frota_pneus WHERE id=t1)<>1 OR (SELECT situacao FROM public.frota_pneus WHERE id=t1)<>'estoque' THEN RAISE EXCEPTION 'Retread not counted'; END IF;
   INSERT INTO public.frota_pneu_movimentos(pneu_id,tipo) VALUES(t1,'descarte');
   rejected:=false;
   BEGIN INSERT INTO public.frota_pneu_movimentos(pneu_id,tipo,veiculo_id,posicao) VALUES(t1,'instalacao',v1,'Estepe'); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%descartado%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Discarded tire moved'; END IF;
   -- Salary history: written on creation and on each salary change only.
   INSERT INTO public.funcionarios(nome,salario) VALUES('Funcionário de teste',2000) RETURNING id INTO f1;
   UPDATE public.funcionarios SET salario=2500 WHERE id=f1;
   UPDATE public.funcionarios SET cargo='Motorista' WHERE id=f1;
   SELECT count(*) INTO n FROM public.funcionario_salarios WHERE funcionario_id=f1;
   IF n<>2 THEN RAISE EXCEPTION 'Salary history has % rows, expected 2', n; END IF;
   INSERT INTO public.frota_documentos(veiculo_id,tipo,validade) VALUES(v1,'crlv',CURRENT_DATE+10);
   -- A driver/read-only account sees no HR or fleet row and cannot write them.
   PERFORM set_config('request.jwt.claim.sub',drv::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',drv,'role','authenticated')::text,true);
   PERFORM set_config('role','authenticated',true);
   IF (SELECT count(*) FROM public.funcionarios)<>0 OR (SELECT count(*) FROM public.funcionario_salarios)<>0 OR (SELECT count(*) FROM public.empresa_documentos)<>0 OR (SELECT count(*) FROM public.frota_documentos)<>0 OR (SELECT count(*) FROM public.frota_pneus)<>0 THEN
     PERFORM set_config('role',me,true); RAISE EXCEPTION 'Non-office account can read fleet or HR rows';
   END IF;
   rejected:=false;
   BEGIN INSERT INTO public.funcionarios(nome) VALUES('Intruso'); EXCEPTION WHEN OTHERS THEN rejected:=true; END;
   IF NOT rejected THEN PERFORM set_config('role',me,true); RAISE EXCEPTION 'Non-admin created an employee'; END IF;
   rejected:=false;
   BEGIN INSERT INTO public.frota_pneu_movimentos(pneu_id,tipo) VALUES(t2,'descarte'); EXCEPTION WHEN OTHERS THEN rejected:=true; END;
   IF NOT rejected THEN PERFORM set_config('role',me,true); RAISE EXCEPTION 'Non-office account moved a tire'; END IF;
   PERFORM set_config('role',me,true);
   RAISE EXCEPTION 'ROLLBACK_OK';
 EXCEPTION WHEN OTHERS THEN PERFORM set_config('role',me,true); IF SQLERRM<>'ROLLBACK_OK' THEN RAISE; END IF;
 END;
END $test$;
SELECT 'ROLLBACK_OK' AS resultado, (SELECT count(*) FROM public.frota_pneus) AS pneus_gravados, (SELECT count(*) FROM public.funcionarios) AS funcionarios_gravados;
