export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      agendamentos: {
        Row: {
          agendado: boolean
          agendado_em: string | null
          agendado_por: string | null
          created_at: string
          data_agendada: string | null
          data_entrada: string | null
          data_solicitacao: string | null
          entrada_em: string | null
          entrada_por: string | null
          entrada_realizada: boolean
          grupo_exibicao: string | null
          horario: string | null
          id: string
          nota_id: string
          observacoes: string | null
          protocolo: string | null
          protocolo_nome: string | null
          protocolo_path: string | null
          solicitado: boolean
          solicitado_em: string | null
          solicitado_por: string | null
          solicitante: string | null
          status: Database["public"]["Enums"]["agendamento_status"]
          status_recebimento: Database["public"]["Enums"]["recebimento_cliente_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agendado?: boolean
          agendado_em?: string | null
          agendado_por?: string | null
          created_at?: string
          data_agendada?: string | null
          data_entrada?: string | null
          data_solicitacao?: string | null
          entrada_em?: string | null
          entrada_por?: string | null
          entrada_realizada?: boolean
          grupo_exibicao?: string | null
          horario?: string | null
          id?: string
          nota_id: string
          observacoes?: string | null
          protocolo?: string | null
          protocolo_nome?: string | null
          protocolo_path?: string | null
          solicitado?: boolean
          solicitado_em?: string | null
          solicitado_por?: string | null
          solicitante?: string | null
          status?: Database["public"]["Enums"]["agendamento_status"]
          status_recebimento?: Database["public"]["Enums"]["recebimento_cliente_status"]
          updated_at?: string
        }
        Update: {
          agendado?: boolean
          agendado_em?: string | null
          agendado_por?: string | null
          created_at?: string
          data_agendada?: string | null
          data_entrada?: string | null
          data_solicitacao?: string | null
          entrada_em?: string | null
          entrada_por?: string | null
          entrada_realizada?: boolean
          grupo_exibicao?: string | null
          horario?: string | null
          id?: string
          nota_id?: string
          observacoes?: string | null
          protocolo?: string | null
          protocolo_nome?: string | null
          protocolo_path?: string | null
          solicitado?: boolean
          solicitado_em?: string | null
          solicitado_por?: string | null
          solicitante?: string | null
          status?: Database["public"]["Enums"]["agendamento_status"]
          status_recebimento?: Database["public"]["Enums"]["recebimento_cliente_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agendamentos_nota_id_fkey"
            columns: ["nota_id"]
            isOneToOne: true
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
        ]
      }
      anexos_recebimento_assinados: {
        Row: {
          carga_entrada_id: string
          created_at: string
          id: string
          mime_type: string
          nome_arquivo: string
          recibo_id: string | null
          registrado_por: string | null
          registrado_por_nome: string | null
          relatorio_id: string | null
          storage_path: string
          versao: number
        }
        ComputedFields: never
        Insert: {
          carga_entrada_id: string
          created_at?: string
          id?: string
          mime_type: string
          nome_arquivo: string
          recibo_id?: string | null
          registrado_por?: string | null
          registrado_por_nome?: string | null
          relatorio_id?: string | null
          storage_path: string
          versao?: number
        }
        Update: {
          carga_entrada_id?: string
          created_at?: string
          id?: string
          mime_type?: string
          nome_arquivo?: string
          recibo_id?: string | null
          registrado_por?: string | null
          registrado_por_nome?: string | null
          relatorio_id?: string | null
          storage_path?: string
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "anexos_recebimento_assinados_carga_entrada_id_fkey"
            columns: ["carga_entrada_id"]
            isOneToOne: false
            referencedRelation: "cargas_entrada"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anexos_recebimento_assinados_recibo_id_fkey"
            columns: ["recibo_id"]
            isOneToOne: false
            referencedRelation: "documentos_recebimento"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anexos_recebimento_assinados_relatorio_id_fkey"
            columns: ["relatorio_id"]
            isOneToOne: false
            referencedRelation: "relatorios_ocorrencias_recebimento"
            referencedColumns: ["id"]
          },
        ]
      }
      assistente_aprendizados: {
        Row: {
          ativo: boolean
          created_at: string
          created_by: string | null
          created_by_nome: string | null
          id: string
          texto: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          created_by?: string | null
          created_by_nome?: string | null
          id?: string
          texto: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          created_by?: string | null
          created_by_nome?: string | null
          id?: string
          texto?: string
        }
        Relationships: []
      }
      assistente_lembretes: {
        Row: {
          concluido_em: string | null
          created_at: string
          id: string
          para_quando: string | null
          texto: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          concluido_em?: string | null
          created_at?: string
          id?: string
          para_quando?: string | null
          texto: string
          user_id?: string
        }
        Update: {
          concluido_em?: string | null
          created_at?: string
          id?: string
          para_quando?: string | null
          texto?: string
          user_id?: string
        }
        Relationships: []
      }
      assistente_mensagens: {
        Row: {
          created_at: string
          id: string
          papel: string
          texto: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          papel: string
          texto: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          papel?: string
          texto?: string
          user_id?: string
        }
        Relationships: []
      }
      assistente_montagem_orientacoes: {
        Row: {
          id: boolean
          texto: string
          updated_at: string
          updated_by: string | null
          updated_by_nome: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          texto?: string
          updated_at?: string
          updated_by?: string | null
          updated_by_nome?: string | null
        }
        Update: {
          id?: boolean
          texto?: string
          updated_at?: string
          updated_by?: string | null
          updated_by_nome?: string | null
        }
        Relationships: []
      }
      auth_tentativas: {
        Row: {
          chave: string
          inicio: string
          quantidade: number
        }
        ComputedFields: never
        Insert: {
          chave: string
          inicio?: string
          quantidade?: number
        }
        Update: {
          chave?: string
          inicio?: string
          quantidade?: number
        }
        Relationships: []
      }
      calculos_frete: {
        Row: {
          created_at: string
          criado_por: string | null
          id: string
          memoria: NonNullable<Json>
          motivo: string
          nota_id: string
          situacao: string
          tabela_id: string | null
          total: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          criado_por?: string | null
          id?: string
          memoria?: NonNullable<Json>
          motivo?: string
          nota_id: string
          situacao: string
          tabela_id?: string | null
          total?: number | null
        }
        Update: {
          created_at?: string
          criado_por?: string | null
          id?: string
          memoria?: NonNullable<Json>
          motivo?: string
          nota_id?: string
          situacao?: string
          tabela_id?: string | null
          total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "calculos_frete_nota_id_fkey"
            columns: ["nota_id"]
            isOneToOne: false
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calculos_frete_tabela_id_fkey"
            columns: ["tabela_id"]
            isOneToOne: false
            referencedRelation: "tabelas_frete"
            referencedColumns: ["id"]
          },
        ]
      }
      canhoto_foto_versoes: {
        Row: {
          autor_id: string
          comprovante_id: string
          created_at: string
          id: string
          motivo: string
          storage_path: string
          versao: number
        }
        ComputedFields: never
        Insert: {
          autor_id: string
          comprovante_id: string
          created_at?: string
          id?: string
          motivo: string
          storage_path: string
          versao: number
        }
        Update: {
          autor_id?: string
          comprovante_id?: string
          created_at?: string
          id?: string
          motivo?: string
          storage_path?: string
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "canhoto_foto_versoes_comprovante_id_fkey"
            columns: ["comprovante_id"]
            isOneToOne: false
            referencedRelation: "comprovantes"
            referencedColumns: ["id"]
          },
        ]
      }
      carga_retornos: {
        Row: {
          anexo_path: string | null
          carga_id: string
          created_at: string
          id: string
          motivo: string
          nota_id: string
          registrado_por: string | null
          registrado_por_nome: string | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          anexo_path?: string | null
          carga_id: string
          created_at?: string
          id?: string
          motivo?: string
          nota_id: string
          registrado_por?: string | null
          registrado_por_nome?: string | null
          tipo?: string
        }
        Update: {
          anexo_path?: string | null
          carga_id?: string
          created_at?: string
          id?: string
          motivo?: string
          nota_id?: string
          registrado_por?: string | null
          registrado_por_nome?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "carga_retornos_carga_id_fkey"
            columns: ["carga_id"]
            isOneToOne: false
            referencedRelation: "cargas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carga_retornos_nota_id_fkey"
            columns: ["nota_id"]
            isOneToOne: false
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
        ]
      }
      cargas: {
        Row: {
          conferente: string | null
          created_at: string
          created_by: string | null
          data_finalizacao: string | null
          data_prevista_saida: string | null
          data_saida: string | null
          id: string
          mapa_anexos: string[]
          mapa_layout: NonNullable<Json>
          mapa_modo: string
          mapa_registro: NonNullable<Json>
          motorista_id: string | null
          numero: number
          observacoes: string | null
          placa: string | null
          situacao: string
          situacao_em: string | null
          situacao_motivo: string | null
          situacao_por: string | null
          status: Database["public"]["Enums"]["carga_status"]
          updated_at: string
          veiculo_id: string | null
        }
        ComputedFields: never
        Insert: {
          conferente?: string | null
          created_at?: string
          created_by?: string | null
          data_finalizacao?: string | null
          data_prevista_saida?: string | null
          data_saida?: string | null
          id?: string
          mapa_anexos?: string[]
          mapa_layout?: NonNullable<Json>
          mapa_modo?: string
          mapa_registro?: NonNullable<Json>
          motorista_id?: string | null
          numero?: number
          observacoes?: string | null
          placa?: string | null
          situacao?: string
          situacao_em?: string | null
          situacao_motivo?: string | null
          situacao_por?: string | null
          status?: Database["public"]["Enums"]["carga_status"]
          updated_at?: string
          veiculo_id?: string | null
        }
        Update: {
          conferente?: string | null
          created_at?: string
          created_by?: string | null
          data_finalizacao?: string | null
          data_prevista_saida?: string | null
          data_saida?: string | null
          id?: string
          mapa_anexos?: string[]
          mapa_layout?: NonNullable<Json>
          mapa_modo?: string
          mapa_registro?: NonNullable<Json>
          motorista_id?: string | null
          numero?: number
          observacoes?: string | null
          placa?: string | null
          situacao?: string
          situacao_em?: string | null
          situacao_motivo?: string | null
          situacao_por?: string | null
          status?: Database["public"]["Enums"]["carga_status"]
          updated_at?: string
          veiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cargas_motorista_id_fkey"
            columns: ["motorista_id"]
            isOneToOne: false
            referencedRelation: "motoristas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cargas_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      cargas_entrada: {
        Row: {
          created_at: string
          created_by: string | null
          data_carregamento: string | null
          data_chegada: string | null
          fornecedor: string
          id: string
          motorista: string | null
          numero_transporte: string
          obs_recebimento: string | null
          observacoes: string | null
          placa: string | null
          previsao_chegada: string | null
          recebido_por: string | null
          recebido_por_nome: string | null
          situacao: string
          situacao_em: string | null
          situacao_motivo: string | null
          situacao_por: string | null
          status: Database["public"]["Enums"]["entrada_status"]
          transportadora: string
          updated_at: string
          veiculo_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          data_carregamento?: string | null
          data_chegada?: string | null
          fornecedor?: string
          id?: string
          motorista?: string | null
          numero_transporte?: string
          obs_recebimento?: string | null
          observacoes?: string | null
          placa?: string | null
          previsao_chegada?: string | null
          recebido_por?: string | null
          recebido_por_nome?: string | null
          situacao?: string
          situacao_em?: string | null
          situacao_motivo?: string | null
          situacao_por?: string | null
          status?: Database["public"]["Enums"]["entrada_status"]
          transportadora?: string
          updated_at?: string
          veiculo_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          data_carregamento?: string | null
          data_chegada?: string | null
          fornecedor?: string
          id?: string
          motorista?: string | null
          numero_transporte?: string
          obs_recebimento?: string | null
          observacoes?: string | null
          placa?: string | null
          previsao_chegada?: string | null
          recebido_por?: string | null
          recebido_por_nome?: string | null
          situacao?: string
          situacao_em?: string | null
          situacao_motivo?: string | null
          situacao_por?: string | null
          status?: Database["public"]["Enums"]["entrada_status"]
          transportadora?: string
          updated_at?: string
          veiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cargas_entrada_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      checklists_recebimento: {
        Row: {
          carga_entrada_id: string
          created_at: string
          dados: NonNullable<Json>
          id: string
          registrado_por: string | null
          registrado_por_nome: string | null
          updated_at: string
          versao: number
        }
        ComputedFields: never
        Insert: {
          carga_entrada_id: string
          created_at?: string
          dados?: NonNullable<Json>
          id?: string
          registrado_por?: string | null
          registrado_por_nome?: string | null
          updated_at?: string
          versao?: number
        }
        Update: {
          carga_entrada_id?: string
          created_at?: string
          dados?: NonNullable<Json>
          id?: string
          registrado_por?: string | null
          registrado_por_nome?: string | null
          updated_at?: string
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "checklists_recebimento_carga_entrada_id_fkey"
            columns: ["carga_entrada_id"]
            isOneToOne: true
            referencedRelation: "cargas_entrada"
            referencedColumns: ["id"]
          },
        ]
      }
      clientes_agendamento: {
        Row: {
          apelido: string
          ativo: boolean
          cnpj: string
          cor: string | null
          created_at: string
          id: string
          necessita_agendamento: boolean
          nome: string
          observacoes: string | null
        }
        ComputedFields: never
        Insert: {
          apelido?: string
          ativo?: boolean
          cnpj: string
          cor?: string | null
          created_at?: string
          id?: string
          necessita_agendamento?: boolean
          nome?: string
          observacoes?: string | null
        }
        Update: {
          apelido?: string
          ativo?: boolean
          cnpj?: string
          cor?: string | null
          created_at?: string
          id?: string
          necessita_agendamento?: boolean
          nome?: string
          observacoes?: string | null
        }
        Relationships: []
      }
      cobranca_itens: {
        Row: {
          ativo: boolean
          cobranca_id: string
          documento_numero: string | null
          documento_tipo: string | null
          financeiro_id: string
          nota_id: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          cobranca_id: string
          documento_numero?: string | null
          documento_tipo?: string | null
          financeiro_id: string
          nota_id: string
          valor: number
        }
        Update: {
          ativo?: boolean
          cobranca_id?: string
          documento_numero?: string | null
          documento_tipo?: string | null
          financeiro_id?: string
          nota_id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "cobranca_itens_cobranca_id_fkey"
            columns: ["cobranca_id"]
            isOneToOne: false
            referencedRelation: "cobrancas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cobranca_itens_financeiro_id_fkey"
            columns: ["financeiro_id"]
            isOneToOne: false
            referencedRelation: "financeiro"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cobranca_itens_nota_id_fkey"
            columns: ["nota_id"]
            isOneToOne: false
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
        ]
      }
      cobranca_pagamento_itens: {
        Row: {
          cobranca_id: string
          financeiro_id: string
          pagamento_id: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          cobranca_id: string
          financeiro_id: string
          pagamento_id: string
          valor: number
        }
        Update: {
          cobranca_id?: string
          financeiro_id?: string
          pagamento_id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "cobranca_pagamento_itens_cobranca_id_financeiro_id_fkey"
            columns: ["cobranca_id", "financeiro_id"]
            isOneToOne: false
            referencedRelation: "cobranca_itens"
            referencedColumns: ["cobranca_id", "financeiro_id"]
          },
          {
            foreignKeyName: "cobranca_pagamento_itens_pagamento_id_fkey"
            columns: ["pagamento_id"]
            isOneToOne: false
            referencedRelation: "cobranca_pagamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      cobranca_pagamentos: {
        Row: {
          cobranca_id: string
          comprovante_path: string | null
          created_at: string
          data_pagamento: string
          estornado: boolean
          estornado_em: string | null
          estornado_por: string | null
          estorno_motivo: string | null
          id: string
          observacao: string
          pedido_documentos: string | null
          registrado_por: string | null
          registrado_por_nome: string | null
          valor: number
        }
        ComputedFields: never
        Insert: {
          cobranca_id: string
          comprovante_path?: string | null
          created_at?: string
          data_pagamento: string
          estornado?: boolean
          estornado_em?: string | null
          estornado_por?: string | null
          estorno_motivo?: string | null
          id?: string
          observacao?: string
          pedido_documentos?: string | null
          registrado_por?: string | null
          registrado_por_nome?: string | null
          valor: number
        }
        Update: {
          cobranca_id?: string
          comprovante_path?: string | null
          created_at?: string
          data_pagamento?: string
          estornado?: boolean
          estornado_em?: string | null
          estornado_por?: string | null
          estorno_motivo?: string | null
          id?: string
          observacao?: string
          pedido_documentos?: string | null
          registrado_por?: string | null
          registrado_por_nome?: string | null
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "cobranca_pagamentos_cobranca_id_fkey"
            columns: ["cobranca_id"]
            isOneToOne: false
            referencedRelation: "cobrancas"
            referencedColumns: ["id"]
          },
        ]
      }
      cobrancas: {
        Row: {
          boleto_numero: string | null
          boleto_vencimento: string | null
          cancelada_motivo: string | null
          created_at: string
          created_by: string | null
          created_by_nome: string | null
          enviada_em: string
          extras: NonNullable<Json>
          fornecedor_id: string | null
          fornecedor_nome: string
          id: string
          numero: number
          observacao: string
          paga_em: string | null
          situacao: string
          titulo: string | null
          valor_total: number
        }
        ComputedFields: never
        Insert: {
          boleto_numero?: string | null
          boleto_vencimento?: string | null
          cancelada_motivo?: string | null
          created_at?: string
          created_by?: string | null
          created_by_nome?: string | null
          enviada_em: string
          extras?: NonNullable<Json>
          fornecedor_id?: string | null
          fornecedor_nome: string
          id?: string
          numero?: never
          observacao?: string
          paga_em?: string | null
          situacao?: string
          titulo?: string | null
          valor_total: number
        }
        Update: {
          boleto_numero?: string | null
          boleto_vencimento?: string | null
          cancelada_motivo?: string | null
          created_at?: string
          created_by?: string | null
          created_by_nome?: string | null
          enviada_em?: string
          extras?: NonNullable<Json>
          fornecedor_id?: string | null
          fornecedor_nome?: string
          id?: string
          numero?: never
          observacao?: string
          paga_em?: string | null
          situacao?: string
          titulo?: string | null
          valor_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "cobrancas_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
        ]
      }
      comprovantes: {
        Row: {
          capturado_em: string
          carga_id: string | null
          created_at: string
          data_entrega: string | null
          entrega_id: string | null
          id: string
          motivo_rejeicao: string | null
          motorista_id: string | null
          nota_envio_id: string | null
          nota_id: string | null
          observacoes_documento: string
          origem_envio: string
          paginas_extras: string[]
          reconhecimento: NonNullable<Json>
          revisado_em: string | null
          revisado_por: string | null
          revisado_por_nome: string | null
          status: string
          storage_path: string
          tipo_documento: string
          triagem: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          capturado_em?: string
          carga_id?: string | null
          created_at?: string
          data_entrega?: string | null
          entrega_id?: string | null
          id: string
          motivo_rejeicao?: string | null
          motorista_id?: string | null
          nota_envio_id?: string | null
          nota_id?: string | null
          observacoes_documento?: string
          origem_envio?: string
          paginas_extras?: string[]
          reconhecimento?: NonNullable<Json>
          revisado_em?: string | null
          revisado_por?: string | null
          revisado_por_nome?: string | null
          status?: string
          storage_path: string
          tipo_documento?: string
          triagem?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          capturado_em?: string
          carga_id?: string | null
          created_at?: string
          data_entrega?: string | null
          entrega_id?: string | null
          id?: string
          motivo_rejeicao?: string | null
          motorista_id?: string | null
          nota_envio_id?: string | null
          nota_id?: string | null
          observacoes_documento?: string
          origem_envio?: string
          paginas_extras?: string[]
          reconhecimento?: NonNullable<Json>
          revisado_em?: string | null
          revisado_por?: string | null
          revisado_por_nome?: string | null
          status?: string
          storage_path?: string
          tipo_documento?: string
          triagem?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comprovantes_carga_id_fkey"
            columns: ["carga_id"]
            isOneToOne: false
            referencedRelation: "cargas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comprovantes_entrega_id_fkey"
            columns: ["entrega_id"]
            isOneToOne: false
            referencedRelation: "entregas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comprovantes_motorista_id_fkey"
            columns: ["motorista_id"]
            isOneToOne: false
            referencedRelation: "motoristas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comprovantes_nota_envio_id_fkey"
            columns: ["nota_envio_id"]
            isOneToOne: false
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comprovantes_nota_id_fkey"
            columns: ["nota_id"]
            isOneToOne: false
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
        ]
      }
      configuracao_descarga: {
        Row: {
          chave: string
          favorecido: string
          pix: string
          tipo_chave: string
        }
        ComputedFields: never
        Insert: {
          chave?: string
          favorecido?: string
          pix?: string
          tipo_chave?: string
        }
        Update: {
          chave?: string
          favorecido?: string
          pix?: string
          tipo_chave?: string
        }
        Relationships: []
      }
      devolucao_alocacoes: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          item_id: string
          pallet_id: string
          quantidade: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          item_id: string
          pallet_id: string
          quantidade: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          item_id?: string
          pallet_id?: string
          quantidade?: number
        }
        Relationships: [
          {
            foreignKeyName: "devolucao_alocacoes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucao_alocacoes_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "devolucao_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucao_alocacoes_pallet_id_fkey"
            columns: ["pallet_id"]
            isOneToOne: false
            referencedRelation: "devolucao_pallets"
            referencedColumns: ["id"]
          },
        ]
      }
      devolucao_coletas: {
        Row: {
          anexos: string[]
          created_at: string
          created_by: string | null
          dados: NonNullable<Json>
          id: string
          itens: NonNullable<Json>
          modalidade: string
          numero: number
        }
        ComputedFields: never
        Insert: {
          anexos?: string[]
          created_at?: string
          created_by?: string | null
          dados?: NonNullable<Json>
          id?: string
          itens?: NonNullable<Json>
          modalidade: string
          numero?: never
        }
        Update: {
          anexos?: string[]
          created_at?: string
          created_by?: string | null
          dados?: NonNullable<Json>
          id?: string
          itens?: NonNullable<Json>
          modalidade?: string
          numero?: never
        }
        Relationships: []
      }
      devolucao_itens: {
        Row: {
          ativo: boolean
          codigo: string
          created_at: string
          descricao: string
          devolucao_id: string
          id: string
          item_numero: string
          lote: string
          motivo: string
          observacoes: string
          quantidade: number
          quantidade_original: number
          retorno_fisico: boolean
          unidade: string
          unidade_original: string
          validade: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          codigo: string
          created_at?: string
          descricao: string
          devolucao_id: string
          id?: string
          item_numero: string
          lote?: string
          motivo: string
          observacoes?: string
          quantidade: number
          quantidade_original: number
          retorno_fisico?: boolean
          unidade: string
          unidade_original: string
          validade?: string | null
        }
        Update: {
          ativo?: boolean
          codigo?: string
          created_at?: string
          descricao?: string
          devolucao_id?: string
          id?: string
          item_numero?: string
          lote?: string
          motivo?: string
          observacoes?: string
          quantidade?: number
          quantidade_original?: number
          retorno_fisico?: boolean
          unidade?: string
          unidade_original?: string
          validade?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "devolucao_itens_devolucao_id_fkey"
            columns: ["devolucao_id"]
            isOneToOne: false
            referencedRelation: "devolucoes"
            referencedColumns: ["id"]
          },
        ]
      }
      devolucao_movimentos: {
        Row: {
          created_at: string
          data_movimento: string
          id: string
          item_id: string
          motivo: string
          observacoes: string
          pallet_id: string | null
          quantidade: number
          registrado_por: string | null
          reserva_id: string | null
          retirado_por: string
          tipo: string
          unidade: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_movimento?: string
          id: string
          item_id: string
          motivo: string
          observacoes?: string
          pallet_id?: string | null
          quantidade: number
          registrado_por?: string | null
          reserva_id?: string | null
          retirado_por?: string
          tipo: string
          unidade: string
        }
        Update: {
          created_at?: string
          data_movimento?: string
          id?: string
          item_id?: string
          motivo?: string
          observacoes?: string
          pallet_id?: string | null
          quantidade?: number
          registrado_por?: string | null
          reserva_id?: string | null
          retirado_por?: string
          tipo?: string
          unidade?: string
        }
        Relationships: [
          {
            foreignKeyName: "devolucao_movimentos_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "devolucao_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucao_movimentos_pallet_id_fkey"
            columns: ["pallet_id"]
            isOneToOne: false
            referencedRelation: "devolucao_pallets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucao_movimentos_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucao_movimentos_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "devolucao_reservas"
            referencedColumns: ["id"]
          },
        ]
      }
      devolucao_pallets: {
        Row: {
          created_at: string
          created_by: string | null
          devolucao_id: string
          id: string
          localizacao: string
          numero: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          devolucao_id: string
          id?: string
          localizacao?: string
          numero: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          devolucao_id?: string
          id?: string
          localizacao?: string
          numero?: number
        }
        Relationships: [
          {
            foreignKeyName: "devolucao_pallets_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucao_pallets_devolucao_id_fkey"
            columns: ["devolucao_id"]
            isOneToOne: false
            referencedRelation: "devolucoes"
            referencedColumns: ["id"]
          },
        ]
      }
      devolucao_reservas: {
        Row: {
          coleta_ref: string | null
          created_at: string
          id: string
          item_id: string
          motivo: string
          pallet_id: string | null
          quantidade: number
          registrado_por: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          coleta_ref?: string | null
          created_at?: string
          id?: string
          item_id: string
          motivo: string
          pallet_id?: string | null
          quantidade: number
          registrado_por?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          coleta_ref?: string | null
          created_at?: string
          id?: string
          item_id?: string
          motivo?: string
          pallet_id?: string | null
          quantidade?: number
          registrado_por?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "devolucao_reservas_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "devolucao_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucao_reservas_pallet_id_fkey"
            columns: ["pallet_id"]
            isOneToOne: false
            referencedRelation: "devolucao_pallets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucao_reservas_registrado_por_fkey"
            columns: ["registrado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      devolucoes: {
        Row: {
          anexo_path: string | null
          cliente: string
          comprovante_id: string | null
          controle: number
          created_at: string
          created_by: string | null
          data_documento: string | null
          data_recebimento: string | null
          documental: string
          enviada_em: string | null
          enviada_por: string | null
          fornecedor: string
          id: string
          motorista_id: string | null
          nota_origem_id: string | null
          numero_nf: string
          numero_origem: string
          observacoes: string
          origem: string
          peso_devolvido: number | null
          peso_origem: string | null
          peso_registrado_em: string | null
          peso_registrado_por: string | null
          prestacao: string
          updated_at: string
          versao: number
        }
        ComputedFields: never
        Insert: {
          anexo_path?: string | null
          cliente?: string
          comprovante_id?: string | null
          controle?: never
          created_at?: string
          created_by?: string | null
          data_documento?: string | null
          data_recebimento?: string | null
          documental?: string
          enviada_em?: string | null
          enviada_por?: string | null
          fornecedor?: string
          id?: string
          motorista_id?: string | null
          nota_origem_id?: string | null
          numero_nf?: string
          numero_origem?: string
          observacoes?: string
          origem?: string
          peso_devolvido?: number | null
          peso_origem?: string | null
          peso_registrado_em?: string | null
          peso_registrado_por?: string | null
          prestacao?: string
          updated_at?: string
          versao?: number
        }
        Update: {
          anexo_path?: string | null
          cliente?: string
          comprovante_id?: string | null
          controle?: never
          created_at?: string
          created_by?: string | null
          data_documento?: string | null
          data_recebimento?: string | null
          documental?: string
          enviada_em?: string | null
          enviada_por?: string | null
          fornecedor?: string
          id?: string
          motorista_id?: string | null
          nota_origem_id?: string | null
          numero_nf?: string
          numero_origem?: string
          observacoes?: string
          origem?: string
          peso_devolvido?: number | null
          peso_origem?: string | null
          peso_registrado_em?: string | null
          peso_registrado_por?: string | null
          prestacao?: string
          updated_at?: string
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "devolucoes_comprovante_id_fkey"
            columns: ["comprovante_id"]
            isOneToOne: true
            referencedRelation: "comprovantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucoes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucoes_enviada_por_fkey"
            columns: ["enviada_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucoes_motorista_id_fkey"
            columns: ["motorista_id"]
            isOneToOne: false
            referencedRelation: "motoristas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "devolucoes_nota_origem_id_fkey"
            columns: ["nota_origem_id"]
            isOneToOne: false
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
        ]
      }
      distancias: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          cidade: string
          fonte: string
          ibge: string | null
          id: string
          km: number
          uf: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          cidade: string
          fonte: string
          ibge?: string | null
          id?: string
          km: number
          uf: string
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          cidade?: string
          fonte?: string
          ibge?: string | null
          id?: string
          km?: number
          uf?: string
        }
        Relationships: [
          {
            foreignKeyName: "distancias_atualizado_por_fkey"
            columns: ["atualizado_por"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      documento_vinculos: {
        Row: {
          carga_id: string | null
          comprovante_id: string
          entrega_id: string | null
          id: string
          nota_id: string | null
        }
        ComputedFields: never
        Insert: {
          carga_id?: string | null
          comprovante_id: string
          entrega_id?: string | null
          id?: string
          nota_id?: string | null
        }
        Update: {
          carga_id?: string | null
          comprovante_id?: string
          entrega_id?: string | null
          id?: string
          nota_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documento_vinculos_carga_id_fkey"
            columns: ["carga_id"]
            isOneToOne: false
            referencedRelation: "cargas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documento_vinculos_comprovante_id_fkey"
            columns: ["comprovante_id"]
            isOneToOne: false
            referencedRelation: "comprovantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documento_vinculos_entrega_id_fkey"
            columns: ["entrega_id"]
            isOneToOne: false
            referencedRelation: "entregas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documento_vinculos_nota_id_fkey"
            columns: ["nota_id"]
            isOneToOne: false
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
        ]
      }
      documentos_cobranca_nota: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          documento_id: string | null
          nota_id: string
          numero: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          documento_id?: string | null
          nota_id: string
          numero: string
          tipo: string
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          documento_id?: string | null
          nota_id?: string
          numero?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "documentos_cobranca_nota_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "documentos_transporte"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_cobranca_nota_nota_id_fkey"
            columns: ["nota_id"]
            isOneToOne: true
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
        ]
      }
      documentos_recebimento: {
        Row: {
          carga_entrada_id: string
          created_at: string
          dados: NonNullable<Json>
          id: string
          registrado_por: string | null
          registrado_por_nome: string | null
          tipo: string
          versao: number
        }
        ComputedFields: never
        Insert: {
          carga_entrada_id: string
          created_at?: string
          dados: NonNullable<Json>
          id?: string
          registrado_por?: string | null
          registrado_por_nome?: string | null
          tipo: string
          versao?: number
        }
        Update: {
          carga_entrada_id?: string
          created_at?: string
          dados?: NonNullable<Json>
          id?: string
          registrado_por?: string | null
          registrado_por_nome?: string | null
          tipo?: string
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "documentos_recebimento_carga_entrada_id_fkey"
            columns: ["carga_entrada_id"]
            isOneToOne: false
            referencedRelation: "cargas_entrada"
            referencedColumns: ["id"]
          },
        ]
      }
      documentos_transporte: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          numero: string
          tipo: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          numero: string
          tipo: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          numero?: string
          tipo?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      empresa_documentos: {
        Row: {
          arquivo_nome: string | null
          arquivo_path: string | null
          created_at: string
          created_by: string | null
          emissao: string | null
          id: string
          numero: string
          observacoes: string
          orgao: string
          tipo: string
          titulo: string
          updated_at: string
          validade: string | null
        }
        ComputedFields: never
        Insert: {
          arquivo_nome?: string | null
          arquivo_path?: string | null
          created_at?: string
          created_by?: string | null
          emissao?: string | null
          id?: string
          numero?: string
          observacoes?: string
          orgao?: string
          tipo: string
          titulo?: string
          updated_at?: string
          validade?: string | null
        }
        Update: {
          arquivo_nome?: string | null
          arquivo_path?: string | null
          created_at?: string
          created_by?: string | null
          emissao?: string | null
          id?: string
          numero?: string
          observacoes?: string
          orgao?: string
          tipo?: string
          titulo?: string
          updated_at?: string
          validade?: string | null
        }
        Relationships: []
      }
      entregas: {
        Row: {
          carga_id: string | null
          confirmada_escritorio: boolean
          created_at: string
          data_evento: string
          id: string
          modalidade: string
          motivo: string | null
          motorista_id: string | null
          nota_id: string
          observacao: string | null
          registrado_por: string | null
          registrado_por_nome: string | null
          resultado: Database["public"]["Enums"]["entrega_resultado"]
          veiculo_id: string | null
        }
        ComputedFields: never
        Insert: {
          carga_id?: string | null
          confirmada_escritorio?: boolean
          created_at?: string
          data_evento?: string
          id?: string
          modalidade?: string
          motivo?: string | null
          motorista_id?: string | null
          nota_id: string
          observacao?: string | null
          registrado_por?: string | null
          registrado_por_nome?: string | null
          resultado: Database["public"]["Enums"]["entrega_resultado"]
          veiculo_id?: string | null
        }
        Update: {
          carga_id?: string | null
          confirmada_escritorio?: boolean
          created_at?: string
          data_evento?: string
          id?: string
          modalidade?: string
          motivo?: string | null
          motorista_id?: string | null
          nota_id?: string
          observacao?: string | null
          registrado_por?: string | null
          registrado_por_nome?: string | null
          resultado?: Database["public"]["Enums"]["entrega_resultado"]
          veiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "entregas_carga_id_fkey"
            columns: ["carga_id"]
            isOneToOne: false
            referencedRelation: "cargas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entregas_motorista_id_fkey"
            columns: ["motorista_id"]
            isOneToOne: false
            referencedRelation: "motoristas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entregas_nota_id_fkey"
            columns: ["nota_id"]
            isOneToOne: false
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entregas_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      financeiro: {
        Row: {
          ajuste: number
          calculo_id: string | null
          comprovante_id: string | null
          created_at: string
          data_entrega: string | null
          distancia: number | null
          entrega_id: string | null
          estado_frete: string
          fornecedor_id: string | null
          id: string
          nota_fiscal_id: string
          observacoes: string | null
          previsao: boolean
          regiao: string | null
          situacao: string
          updated_at: string
          valor_ad_valorem: number
          valor_base: number
          valor_desconto: number
          valor_frete: number
          valor_icms: number
          valor_manual: number | null
          valor_pedagio: number
          valor_taxa_extra: number
          valor_tributos: number
        }
        ComputedFields: never
        Insert: {
          ajuste?: number
          calculo_id?: string | null
          comprovante_id?: string | null
          created_at?: string
          data_entrega?: string | null
          distancia?: number | null
          entrega_id?: string | null
          estado_frete?: string
          fornecedor_id?: string | null
          id?: string
          nota_fiscal_id: string
          observacoes?: string | null
          previsao?: boolean
          regiao?: string | null
          situacao?: string
          updated_at?: string
          valor_ad_valorem?: number
          valor_base?: number
          valor_desconto?: number
          valor_frete?: number
          valor_icms?: number
          valor_manual?: number | null
          valor_pedagio?: number
          valor_taxa_extra?: number
          valor_tributos?: number
        }
        Update: {
          ajuste?: number
          calculo_id?: string | null
          comprovante_id?: string | null
          created_at?: string
          data_entrega?: string | null
          distancia?: number | null
          entrega_id?: string | null
          estado_frete?: string
          fornecedor_id?: string | null
          id?: string
          nota_fiscal_id?: string
          observacoes?: string | null
          previsao?: boolean
          regiao?: string | null
          situacao?: string
          updated_at?: string
          valor_ad_valorem?: number
          valor_base?: number
          valor_desconto?: number
          valor_frete?: number
          valor_icms?: number
          valor_manual?: number | null
          valor_pedagio?: number
          valor_taxa_extra?: number
          valor_tributos?: number
        }
        Relationships: [
          {
            foreignKeyName: "financeiro_calculo_id_fkey"
            columns: ["calculo_id"]
            isOneToOne: false
            referencedRelation: "calculos_frete"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financeiro_comprovante_id_fkey"
            columns: ["comprovante_id"]
            isOneToOne: false
            referencedRelation: "comprovantes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financeiro_entrega_id_fkey"
            columns: ["entrega_id"]
            isOneToOne: false
            referencedRelation: "entregas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financeiro_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financeiro_nota_fiscal_id_fkey"
            columns: ["nota_fiscal_id"]
            isOneToOne: true
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
        ]
      }
      fornecedores: {
        Row: {
          area_operacional: string
          ativo: boolean
          cidade: string | null
          cnpj: string
          contatos: string | null
          created_at: string
          desconta_devolucao_frete: boolean
          desconto_percent: number
          endereco: string | null
          icms_percent: number
          id: string
          nome: string
          nome_fantasia: string | null
          observacoes: string | null
          pedagio: number
          taxa_extra: number
          tipo_calculo: string
          uf: string | null
          updated_at: string
          valor_base: number
          valor_carrada: number | null
          valor_minimo: number
          valor_pallet: number | null
          valor_volume: number | null
        }
        ComputedFields: never
        Insert: {
          area_operacional?: string
          ativo?: boolean
          cidade?: string | null
          cnpj: string
          contatos?: string | null
          created_at?: string
          desconta_devolucao_frete?: boolean
          desconto_percent?: number
          endereco?: string | null
          icms_percent?: number
          id?: string
          nome: string
          nome_fantasia?: string | null
          observacoes?: string | null
          pedagio?: number
          taxa_extra?: number
          tipo_calculo?: string
          uf?: string | null
          updated_at?: string
          valor_base?: number
          valor_carrada?: number | null
          valor_minimo?: number
          valor_pallet?: number | null
          valor_volume?: number | null
        }
        Update: {
          area_operacional?: string
          ativo?: boolean
          cidade?: string | null
          cnpj?: string
          contatos?: string | null
          created_at?: string
          desconta_devolucao_frete?: boolean
          desconto_percent?: number
          endereco?: string | null
          icms_percent?: number
          id?: string
          nome?: string
          nome_fantasia?: string | null
          observacoes?: string | null
          pedagio?: number
          taxa_extra?: number
          tipo_calculo?: string
          uf?: string | null
          updated_at?: string
          valor_base?: number
          valor_carrada?: number | null
          valor_minimo?: number
          valor_pallet?: number | null
          valor_volume?: number | null
        }
        Relationships: []
      }
      frete_alteracoes_manuais: {
        Row: {
          created_at: string
          financeiro_id: string
          id: string
          motivo: string
          nota_id: string
          registrado_por: string | null
          registrado_por_nome: string | null
          valor_anterior: number
          valor_calculado: number
          valor_novo: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          financeiro_id: string
          id?: string
          motivo?: string
          nota_id: string
          registrado_por?: string | null
          registrado_por_nome?: string | null
          valor_anterior: number
          valor_calculado: number
          valor_novo: number
        }
        Update: {
          created_at?: string
          financeiro_id?: string
          id?: string
          motivo?: string
          nota_id?: string
          registrado_por?: string | null
          registrado_por_nome?: string | null
          valor_anterior?: number
          valor_calculado?: number
          valor_novo?: number
        }
        Relationships: [
          {
            foreignKeyName: "frete_alteracoes_manuais_financeiro_id_fkey"
            columns: ["financeiro_id"]
            isOneToOne: false
            referencedRelation: "financeiro"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frete_alteracoes_manuais_nota_id_fkey"
            columns: ["nota_id"]
            isOneToOne: false
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
        ]
      }
      frete_pallets: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          descarga: number
          nota_id: string
          pallets: number | null
          valor_pallet: number | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          descarga?: number
          nota_id: string
          pallets?: number | null
          valor_pallet?: number | null
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          descarga?: number
          nota_id?: string
          pallets?: number | null
          valor_pallet?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "frete_pallets_nota_id_fkey"
            columns: ["nota_id"]
            isOneToOne: true
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_documentos: {
        Row: {
          arquivo_nome: string | null
          arquivo_path: string | null
          created_at: string
          created_by: string | null
          emissao: string | null
          id: string
          numero: string
          observacoes: string
          orgao: string
          tipo: string
          titulo: string
          updated_at: string
          validade: string | null
          veiculo_id: string
        }
        ComputedFields: never
        Insert: {
          arquivo_nome?: string | null
          arquivo_path?: string | null
          created_at?: string
          created_by?: string | null
          emissao?: string | null
          id?: string
          numero?: string
          observacoes?: string
          orgao?: string
          tipo: string
          titulo?: string
          updated_at?: string
          validade?: string | null
          veiculo_id: string
        }
        Update: {
          arquivo_nome?: string | null
          arquivo_path?: string | null
          created_at?: string
          created_by?: string | null
          emissao?: string | null
          id?: string
          numero?: string
          observacoes?: string
          orgao?: string
          tipo?: string
          titulo?: string
          updated_at?: string
          validade?: string | null
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "frota_documentos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_manutencoes: {
        Row: {
          arquivo_nome: string | null
          arquivo_path: string | null
          created_at: string
          created_by: string | null
          data: string
          descricao: string
          fornecedor: string
          id: string
          km: number | null
          nota_fiscal: string
          observacoes: string
          proxima_data: string | null
          proxima_km: number | null
          tipo: string
          updated_at: string
          valor: number
          veiculo_id: string
        }
        ComputedFields: never
        Insert: {
          arquivo_nome?: string | null
          arquivo_path?: string | null
          created_at?: string
          created_by?: string | null
          data?: string
          descricao: string
          fornecedor?: string
          id?: string
          km?: number | null
          nota_fiscal?: string
          observacoes?: string
          proxima_data?: string | null
          proxima_km?: number | null
          tipo: string
          updated_at?: string
          valor?: number
          veiculo_id: string
        }
        Update: {
          arquivo_nome?: string | null
          arquivo_path?: string | null
          created_at?: string
          created_by?: string | null
          data?: string
          descricao?: string
          fornecedor?: string
          id?: string
          km?: number | null
          nota_fiscal?: string
          observacoes?: string
          proxima_data?: string | null
          proxima_km?: number | null
          tipo?: string
          updated_at?: string
          valor?: number
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "frota_manutencoes_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_pneu_movimentos: {
        Row: {
          created_at: string
          created_by: string | null
          data: string
          id: string
          km: number | null
          observacoes: string
          pneu_id: string
          posicao: string | null
          sulco_mm: number | null
          tipo: string
          valor: number | null
          veiculo_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          data?: string
          id?: string
          km?: number | null
          observacoes?: string
          pneu_id: string
          posicao?: string | null
          sulco_mm?: number | null
          tipo: string
          valor?: number | null
          veiculo_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          data?: string
          id?: string
          km?: number | null
          observacoes?: string
          pneu_id?: string
          posicao?: string | null
          sulco_mm?: number | null
          tipo?: string
          valor?: number | null
          veiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "frota_pneu_movimentos_pneu_id_fkey"
            columns: ["pneu_id"]
            isOneToOne: false
            referencedRelation: "frota_pneus"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "frota_pneu_movimentos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      frota_pneus: {
        Row: {
          created_at: string
          created_by: string | null
          data_compra: string | null
          dot: string
          fornecedor: string
          id: string
          km_instalacao: number | null
          marca: string
          medida: string
          modelo: string
          nota_fiscal: string
          numero_fogo: string
          observacoes: string
          posicao: string | null
          recapagens: number
          situacao: string
          sulco_mm: number | null
          updated_at: string
          valor: number | null
          veiculo_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          data_compra?: string | null
          dot?: string
          fornecedor?: string
          id?: string
          km_instalacao?: number | null
          marca?: string
          medida?: string
          modelo?: string
          nota_fiscal?: string
          numero_fogo: string
          observacoes?: string
          posicao?: string | null
          recapagens?: number
          situacao?: string
          sulco_mm?: number | null
          updated_at?: string
          valor?: number | null
          veiculo_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          data_compra?: string | null
          dot?: string
          fornecedor?: string
          id?: string
          km_instalacao?: number | null
          marca?: string
          medida?: string
          modelo?: string
          nota_fiscal?: string
          numero_fogo?: string
          observacoes?: string
          posicao?: string | null
          recapagens?: number
          situacao?: string
          sulco_mm?: number | null
          updated_at?: string
          valor?: number | null
          veiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "frota_pneus_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      funcionario_documentos: {
        Row: {
          arquivo_nome: string | null
          arquivo_path: string | null
          created_at: string
          created_by: string | null
          emissao: string | null
          funcionario_id: string
          id: string
          numero: string
          observacoes: string
          orgao: string
          tipo: string
          titulo: string
          updated_at: string
          validade: string | null
        }
        ComputedFields: never
        Insert: {
          arquivo_nome?: string | null
          arquivo_path?: string | null
          created_at?: string
          created_by?: string | null
          emissao?: string | null
          funcionario_id: string
          id?: string
          numero?: string
          observacoes?: string
          orgao?: string
          tipo: string
          titulo?: string
          updated_at?: string
          validade?: string | null
        }
        Update: {
          arquivo_nome?: string | null
          arquivo_path?: string | null
          created_at?: string
          created_by?: string | null
          emissao?: string | null
          funcionario_id?: string
          id?: string
          numero?: string
          observacoes?: string
          orgao?: string
          tipo?: string
          titulo?: string
          updated_at?: string
          validade?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "funcionario_documentos_funcionario_id_fkey"
            columns: ["funcionario_id"]
            isOneToOne: false
            referencedRelation: "funcionarios"
            referencedColumns: ["id"]
          },
        ]
      }
      funcionario_salarios: {
        Row: {
          created_at: string
          created_by: string | null
          funcionario_id: string
          id: string
          salario: number | null
          salario_tipo: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          funcionario_id: string
          id?: string
          salario?: number | null
          salario_tipo?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          funcionario_id?: string
          id?: string
          salario?: number | null
          salario_tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "funcionario_salarios_funcionario_id_fkey"
            columns: ["funcionario_id"]
            isOneToOne: false
            referencedRelation: "funcionarios"
            referencedColumns: ["id"]
          },
        ]
      }
      funcionarios: {
        Row: {
          admissao: string | null
          aso_data: string | null
          aso_tipo: string
          aso_validade: string | null
          ativo: boolean
          beneficios: string
          cargo: string
          cnh: string
          cnh_categoria: string
          cnh_validade: string | null
          cpf: string
          created_at: string
          created_by: string | null
          data_nascimento: string | null
          demissao: string | null
          dia_pagamento: number | null
          email: string
          endereco: string
          ferias_limite: string | null
          id: string
          nome: string
          observacoes: string
          pix: string
          rg: string
          salario: number | null
          salario_detalhes: string
          salario_tipo: string
          setor: string
          telefone: string
          updated_at: string
          vinculo: string
        }
        ComputedFields: never
        Insert: {
          admissao?: string | null
          aso_data?: string | null
          aso_tipo?: string
          aso_validade?: string | null
          ativo?: boolean
          beneficios?: string
          cargo?: string
          cnh?: string
          cnh_categoria?: string
          cnh_validade?: string | null
          cpf?: string
          created_at?: string
          created_by?: string | null
          data_nascimento?: string | null
          demissao?: string | null
          dia_pagamento?: number | null
          email?: string
          endereco?: string
          ferias_limite?: string | null
          id?: string
          nome: string
          observacoes?: string
          pix?: string
          rg?: string
          salario?: number | null
          salario_detalhes?: string
          salario_tipo?: string
          setor?: string
          telefone?: string
          updated_at?: string
          vinculo?: string
        }
        Update: {
          admissao?: string | null
          aso_data?: string | null
          aso_tipo?: string
          aso_validade?: string | null
          ativo?: boolean
          beneficios?: string
          cargo?: string
          cnh?: string
          cnh_categoria?: string
          cnh_validade?: string | null
          cpf?: string
          created_at?: string
          created_by?: string | null
          data_nascimento?: string | null
          demissao?: string | null
          dia_pagamento?: number | null
          email?: string
          endereco?: string
          ferias_limite?: string | null
          id?: string
          nome?: string
          observacoes?: string
          pix?: string
          rg?: string
          salario?: number | null
          salario_detalhes?: string
          salario_tipo?: string
          setor?: string
          telefone?: string
          updated_at?: string
          vinculo?: string
        }
        Relationships: []
      }
      historico: {
        Row: {
          acao: string
          created_at: string
          descricao: string
          entidade: string
          entidade_id: string | null
          id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          acao: string
          created_at?: string
          descricao: string
          entidade: string
          entidade_id?: string | null
          id?: string
          user_id?: string | null
        }
        Update: {
          acao?: string
          created_at?: string
          descricao?: string
          entidade?: string
          entidade_id?: string | null
          id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      login_motoristas: {
        Row: {
          cpf: string
          email_interno: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cpf: string
          email_interno: string
          user_id: string
        }
        Update: {
          cpf?: string
          email_interno?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "login_motoristas_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      motoristas: {
        Row: {
          ativo: boolean
          categoria: string | null
          cnh: string | null
          cpf: string | null
          created_at: string
          id: string
          nome: string
          observacoes: string | null
          situacao: Database["public"]["Enums"]["motorista_situacao"]
          telefone: string | null
          updated_at: string
          user_id: string | null
          validade_cnh: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          categoria?: string | null
          cnh?: string | null
          cpf?: string | null
          created_at?: string
          id?: string
          nome: string
          observacoes?: string | null
          situacao?: Database["public"]["Enums"]["motorista_situacao"]
          telefone?: string | null
          updated_at?: string
          user_id?: string | null
          validade_cnh?: string | null
        }
        Update: {
          ativo?: boolean
          categoria?: string | null
          cnh?: string | null
          cpf?: string | null
          created_at?: string
          id?: string
          nome?: string
          observacoes?: string | null
          situacao?: Database["public"]["Enums"]["motorista_situacao"]
          telefone?: string | null
          updated_at?: string
          user_id?: string | null
          validade_cnh?: string | null
        }
        Relationships: []
      }
      nota_edicao_versoes: {
        Row: {
          anterior: NonNullable<Json>
          atual: NonNullable<Json>
          autor: string
          carga_entrada_id: string
          criado_em: string
          id: string
          motivo: string
          nota_id: string
        }
        ComputedFields: never
        Insert: {
          anterior: NonNullable<Json>
          atual: NonNullable<Json>
          autor: string
          carga_entrada_id: string
          criado_em?: string
          id?: string
          motivo: string
          nota_id: string
        }
        Update: {
          anterior?: NonNullable<Json>
          atual?: NonNullable<Json>
          autor?: string
          carga_entrada_id?: string
          criado_em?: string
          id?: string
          motivo?: string
          nota_id?: string
        }
        Relationships: []
      }
      nota_refaturas: {
        Row: {
          created_at: string
          criada_agora: boolean
          id: string
          nota_nova_id: string
          nota_origem_id: string
          registrado_por: string | null
          registrado_por_nome: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          criada_agora?: boolean
          id?: string
          nota_nova_id: string
          nota_origem_id: string
          registrado_por?: string | null
          registrado_por_nome?: string | null
        }
        Update: {
          created_at?: string
          criada_agora?: boolean
          id?: string
          nota_nova_id?: string
          nota_origem_id?: string
          registrado_por?: string | null
          registrado_por_nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nota_refaturas_nota_nova_id_fkey"
            columns: ["nota_nova_id"]
            isOneToOne: true
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nota_refaturas_nota_origem_id_fkey"
            columns: ["nota_origem_id"]
            isOneToOne: false
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
        ]
      }
      nota_servicos: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          descarga: number | null
          diaria: number | null
          nota_id: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          descarga?: number | null
          diaria?: number | null
          nota_id: string
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          descarga?: number | null
          diaria?: number | null
          nota_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "nota_servicos_nota_id_fkey"
            columns: ["nota_id"]
            isOneToOne: true
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
        ]
      }
      notas_dff: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          chave_cte: string
          dff: string
          nota_id: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          chave_cte?: string
          dff?: string
          nota_id: string
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          chave_cte?: string
          dff?: string
          nota_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notas_dff_nota_id_fkey"
            columns: ["nota_id"]
            isOneToOne: true
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
        ]
      }
      notas_fiscais: {
        Row: {
          agendamento: boolean
          carga_entrada_id: string | null
          carga_id: string | null
          cfops: string[]
          chave_nfe: string | null
          chaves_agrupadas: string[]
          cidade: string
          cliente: string
          cnpj_destinatario: string | null
          cnpj_emissor: string | null
          created_at: string
          created_by: string | null
          data_chegada: string
          data_emissao: string | null
          data_limite: string | null
          destino_entrega_cidade: string | null
          destino_entrega_uf: string | null
          fornecedor: string
          grupo_importacao: string | null
          id: string
          itens_xml: NonNullable<Json>
          numero: string
          numeros_agrupados: string[]
          observacoes: string | null
          origem: string
          peso: number
          peso_frete: number | null
          planejamento_id: string | null
          previsao_entrega: string | null
          previsao_entrega_na_baixa: string | null
          previsao_entrega_original: string | null
          recebida: boolean
          recebida_em: string | null
          recebida_por: string | null
          recebida_por_nome: string | null
          refatura: string | null
          regiao: string | null
          romaneio_id: string | null
          serie: string | null
          status: Database["public"]["Enums"]["nota_status"]
          tabela_frete_id: string | null
          uf: string | null
          updated_at: string
          valor: number
          volumes: number
        }
        ComputedFields: never
        Insert: {
          agendamento?: boolean
          carga_entrada_id?: string | null
          carga_id?: string | null
          cfops?: string[]
          chave_nfe?: string | null
          chaves_agrupadas?: string[]
          cidade?: string
          cliente?: string
          cnpj_destinatario?: string | null
          cnpj_emissor?: string | null
          created_at?: string
          created_by?: string | null
          data_chegada?: string
          data_emissao?: string | null
          data_limite?: string | null
          destino_entrega_cidade?: string | null
          destino_entrega_uf?: string | null
          fornecedor?: string
          grupo_importacao?: string | null
          id?: string
          itens_xml?: NonNullable<Json>
          numero: string
          numeros_agrupados?: string[]
          observacoes?: string | null
          origem?: string
          peso?: number
          peso_frete?: number | null
          planejamento_id?: string | null
          previsao_entrega?: string | null
          previsao_entrega_na_baixa?: string | null
          previsao_entrega_original?: string | null
          recebida?: boolean
          recebida_em?: string | null
          recebida_por?: string | null
          recebida_por_nome?: string | null
          refatura?: string | null
          regiao?: string | null
          romaneio_id?: string | null
          serie?: string | null
          status?: Database["public"]["Enums"]["nota_status"]
          tabela_frete_id?: string | null
          uf?: string | null
          updated_at?: string
          valor?: number
          volumes?: number
        }
        Update: {
          agendamento?: boolean
          carga_entrada_id?: string | null
          carga_id?: string | null
          cfops?: string[]
          chave_nfe?: string | null
          chaves_agrupadas?: string[]
          cidade?: string
          cliente?: string
          cnpj_destinatario?: string | null
          cnpj_emissor?: string | null
          created_at?: string
          created_by?: string | null
          data_chegada?: string
          data_emissao?: string | null
          data_limite?: string | null
          destino_entrega_cidade?: string | null
          destino_entrega_uf?: string | null
          fornecedor?: string
          grupo_importacao?: string | null
          id?: string
          itens_xml?: NonNullable<Json>
          numero?: string
          numeros_agrupados?: string[]
          observacoes?: string | null
          origem?: string
          peso?: number
          peso_frete?: number | null
          planejamento_id?: string | null
          previsao_entrega?: string | null
          previsao_entrega_na_baixa?: string | null
          previsao_entrega_original?: string | null
          recebida?: boolean
          recebida_em?: string | null
          recebida_por?: string | null
          recebida_por_nome?: string | null
          refatura?: string | null
          regiao?: string | null
          romaneio_id?: string | null
          serie?: string | null
          status?: Database["public"]["Enums"]["nota_status"]
          tabela_frete_id?: string | null
          uf?: string | null
          updated_at?: string
          valor?: number
          volumes?: number
        }
        Relationships: [
          {
            foreignKeyName: "notas_fiscais_carga_entrada_id_fkey"
            columns: ["carga_entrada_id"]
            isOneToOne: false
            referencedRelation: "cargas_entrada"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notas_fiscais_carga_id_fkey"
            columns: ["carga_id"]
            isOneToOne: false
            referencedRelation: "cargas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notas_fiscais_planejamento_id_fkey"
            columns: ["planejamento_id"]
            isOneToOne: false
            referencedRelation: "planejamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notas_fiscais_romaneio_id_fkey"
            columns: ["romaneio_id"]
            isOneToOne: false
            referencedRelation: "romaneios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notas_fiscais_tabela_frete_id_fkey"
            columns: ["tabela_frete_id"]
            isOneToOne: false
            referencedRelation: "tabelas_frete"
            referencedColumns: ["id"]
          },
        ]
      }
      notificacoes_dispensadas: {
        Row: {
          created_at: string
          evento_chave: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          evento_chave: string
          user_id: string
        }
        Update: {
          created_at?: string
          evento_chave?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notificacoes_dispensadas_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ocorrencia_eventos: {
        Row: {
          acao: string
          anterior: Json | null
          atual: NonNullable<Json>
          created_at: string
          id: string
          nota_id: string
          ocorrencia_id: string
          usuario_id: string | null
          usuario_nome: string | null
        }
        ComputedFields: never
        Insert: {
          acao: string
          anterior?: Json | null
          atual: NonNullable<Json>
          created_at?: string
          id?: string
          nota_id: string
          ocorrencia_id: string
          usuario_id?: string | null
          usuario_nome?: string | null
        }
        Update: {
          acao?: string
          anterior?: Json | null
          atual?: NonNullable<Json>
          created_at?: string
          id?: string
          nota_id?: string
          ocorrencia_id?: string
          usuario_id?: string | null
          usuario_nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ocorrencia_eventos_nota_id_fkey"
            columns: ["nota_id"]
            isOneToOne: false
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ocorrencia_eventos_ocorrencia_id_fkey"
            columns: ["ocorrencia_id"]
            isOneToOne: false
            referencedRelation: "ocorrencias"
            referencedColumns: ["id"]
          },
        ]
      }
      ocorrencias: {
        Row: {
          anexo_path: string | null
          anexos_paths: string[]
          carga_entrada_id: string | null
          carga_id: string | null
          chave_nfe: string | null
          created_at: string
          data_ocorrencia: string
          descricao: string
          etapa: string
          excluida_em: string | null
          exclusao_motivo: string | null
          id: string
          item_numero: string | null
          nota_id: string
          observacao_posterior: string
          origem: string
          produto_codigo: string | null
          produto_descricao: string | null
          quantidade: number | null
          quantidade_item: number | null
          registrado_por: string | null
          registrado_por_nome: string | null
          resolucao: string
          resolvida_em: string | null
          resolvida_por: string | null
          status: Database["public"]["Enums"]["ocorrencia_status"]
          tipo: Database["public"]["Enums"]["ocorrencia_tipo"]
          unidade: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          anexo_path?: string | null
          anexos_paths?: string[]
          carga_entrada_id?: string | null
          carga_id?: string | null
          chave_nfe?: string | null
          created_at?: string
          data_ocorrencia?: string
          descricao?: string
          etapa?: string
          excluida_em?: string | null
          exclusao_motivo?: string | null
          id?: string
          item_numero?: string | null
          nota_id: string
          observacao_posterior?: string
          origem?: string
          produto_codigo?: string | null
          produto_descricao?: string | null
          quantidade?: number | null
          quantidade_item?: number | null
          registrado_por?: string | null
          registrado_por_nome?: string | null
          resolucao?: string
          resolvida_em?: string | null
          resolvida_por?: string | null
          status?: Database["public"]["Enums"]["ocorrencia_status"]
          tipo: Database["public"]["Enums"]["ocorrencia_tipo"]
          unidade?: string | null
          updated_at?: string
        }
        Update: {
          anexo_path?: string | null
          anexos_paths?: string[]
          carga_entrada_id?: string | null
          carga_id?: string | null
          chave_nfe?: string | null
          created_at?: string
          data_ocorrencia?: string
          descricao?: string
          etapa?: string
          excluida_em?: string | null
          exclusao_motivo?: string | null
          id?: string
          item_numero?: string | null
          nota_id?: string
          observacao_posterior?: string
          origem?: string
          produto_codigo?: string | null
          produto_descricao?: string | null
          quantidade?: number | null
          quantidade_item?: number | null
          registrado_por?: string | null
          registrado_por_nome?: string | null
          resolucao?: string
          resolvida_em?: string | null
          resolvida_por?: string | null
          status?: Database["public"]["Enums"]["ocorrencia_status"]
          tipo?: Database["public"]["Enums"]["ocorrencia_tipo"]
          unidade?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ocorrencias_carga_entrada_id_fkey"
            columns: ["carga_entrada_id"]
            isOneToOne: false
            referencedRelation: "cargas_entrada"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ocorrencias_carga_id_fkey"
            columns: ["carga_id"]
            isOneToOne: false
            referencedRelation: "cargas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ocorrencias_nota_id_fkey"
            columns: ["nota_id"]
            isOneToOne: false
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
        ]
      }
      pedido_notas: {
        Row: {
          created_at: string
          nota_id: string
          pedido_id: string
          registrado_por: string | null
          registrado_por_nome: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          nota_id: string
          pedido_id: string
          registrado_por?: string | null
          registrado_por_nome?: string | null
        }
        Update: {
          created_at?: string
          nota_id?: string
          pedido_id?: string
          registrado_por?: string | null
          registrado_por_nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pedido_notas_nota_id_fkey"
            columns: ["nota_id"]
            isOneToOne: false
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_notas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_fornecedor"
            referencedColumns: ["id"]
          },
        ]
      }
      pedidos_fornecedor: {
        Row: {
          agenda_cliente: string | null
          agenda_data: string | null
          agenda_em: string | null
          agenda_obs: string
          agenda_por_nome: string | null
          carga_id: string | null
          cidade: string
          cliente: string
          cnpj: string
          created_at: string
          created_by: string | null
          data_faturamento: string | null
          data_tela: string | null
          faturado_em: string | null
          faturado_por: string | null
          faturado_por_nome: string | null
          fornecedor: string
          id: string
          m3: number
          numero_pedido: string
          observacoes: string
          peso: number
          planejamento_id: string | null
          romaneio_id: string | null
          rota: string
          status: string
          status_fornecedor: string
          updated_at: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          agenda_cliente?: string | null
          agenda_data?: string | null
          agenda_em?: string | null
          agenda_obs?: string
          agenda_por_nome?: string | null
          carga_id?: string | null
          cidade?: string
          cliente?: string
          cnpj?: string
          created_at?: string
          created_by?: string | null
          data_faturamento?: string | null
          data_tela?: string | null
          faturado_em?: string | null
          faturado_por?: string | null
          faturado_por_nome?: string | null
          fornecedor?: string
          id?: string
          m3?: number
          numero_pedido: string
          observacoes?: string
          peso?: number
          planejamento_id?: string | null
          romaneio_id?: string | null
          rota?: string
          status?: string
          status_fornecedor?: string
          updated_at?: string
          valor?: number
        }
        Update: {
          agenda_cliente?: string | null
          agenda_data?: string | null
          agenda_em?: string | null
          agenda_obs?: string
          agenda_por_nome?: string | null
          carga_id?: string | null
          cidade?: string
          cliente?: string
          cnpj?: string
          created_at?: string
          created_by?: string | null
          data_faturamento?: string | null
          data_tela?: string | null
          faturado_em?: string | null
          faturado_por?: string | null
          faturado_por_nome?: string | null
          fornecedor?: string
          id?: string
          m3?: number
          numero_pedido?: string
          observacoes?: string
          peso?: number
          planejamento_id?: string | null
          romaneio_id?: string | null
          rota?: string
          status?: string
          status_fornecedor?: string
          updated_at?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "pedidos_fornecedor_carga_id_fkey"
            columns: ["carga_id"]
            isOneToOne: false
            referencedRelation: "cargas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_fornecedor_planejamento_id_fkey"
            columns: ["planejamento_id"]
            isOneToOne: false
            referencedRelation: "planejamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_fornecedor_romaneio_id_fkey"
            columns: ["romaneio_id"]
            isOneToOne: false
            referencedRelation: "romaneios"
            referencedColumns: ["id"]
          },
        ]
      }
      planejamentos: {
        Row: {
          carga_id: string | null
          composicao: Json | null
          created_at: string
          created_by: string | null
          created_by_nome: string | null
          encerrado_em: string | null
          encerrado_por: string | null
          id: string
          identificacao: string
          numero: string
          observacoes: string
          sequencia: NonNullable<Json>
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          carga_id?: string | null
          composicao?: Json | null
          created_at?: string
          created_by?: string | null
          created_by_nome?: string | null
          encerrado_em?: string | null
          encerrado_por?: string | null
          id?: string
          identificacao?: string
          numero: string
          observacoes?: string
          sequencia?: NonNullable<Json>
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          carga_id?: string | null
          composicao?: Json | null
          created_at?: string
          created_by?: string | null
          created_by_nome?: string | null
          encerrado_em?: string | null
          encerrado_por?: string | null
          id?: string
          identificacao?: string
          numero?: string
          observacoes?: string
          sequencia?: NonNullable<Json>
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "planejamentos_carga_id_fkey"
            columns: ["carga_id"]
            isOneToOne: false
            referencedRelation: "cargas"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          id: string
          nome: string
          status_acesso: string
          telefone: string | null
          tema: string | null
          tipo_acesso: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          id: string
          nome?: string
          status_acesso?: string
          telefone?: string | null
          tema?: string | null
          tipo_acesso?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          nome?: string
          status_acesso?: string
          telefone?: string | null
          tema?: string | null
          tipo_acesso?: string
          updated_at?: string
        }
        Relationships: []
      }
      recibo_descarga_cliente_notas: {
        Row: {
          nota_id: string
          recibo_id: string
        }
        ComputedFields: never
        Insert: {
          nota_id: string
          recibo_id: string
        }
        Update: {
          nota_id?: string
          recibo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recibo_descarga_cliente_notas_nota_id_fkey"
            columns: ["nota_id"]
            isOneToOne: false
            referencedRelation: "notas_fiscais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibo_descarga_cliente_notas_recibo_id_fkey"
            columns: ["recibo_id"]
            isOneToOne: false
            referencedRelation: "recibos_descarga_cliente"
            referencedColumns: ["id"]
          },
        ]
      }
      recibo_descarga_fotos: {
        Row: {
          created_at: string
          created_by: string
          created_by_nome: string
          descartado: boolean
          descartado_motivo: string | null
          id: string
          leitura: NonNullable<Json>
          observacao: string
          recibo_id: string | null
          storage_path: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          created_by_nome?: string
          descartado?: boolean
          descartado_motivo?: string | null
          id?: string
          leitura?: NonNullable<Json>
          observacao?: string
          recibo_id?: string | null
          storage_path: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          created_by_nome?: string
          descartado?: boolean
          descartado_motivo?: string | null
          id?: string
          leitura?: NonNullable<Json>
          observacao?: string
          recibo_id?: string | null
          storage_path?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "recibo_descarga_fotos_recibo_id_fkey"
            columns: ["recibo_id"]
            isOneToOne: true
            referencedRelation: "recibos_descarga_cliente"
            referencedColumns: ["id"]
          },
        ]
      }
      recibo_recebimento_eventos: {
        Row: {
          created_at: string
          id: string
          motivo: string
          recibo_id: string
          registrado_por: string | null
          registrado_por_nome: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          motivo: string
          recibo_id: string
          registrado_por?: string | null
          registrado_por_nome?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          motivo?: string
          recibo_id?: string
          registrado_por?: string | null
          registrado_por_nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recibo_recebimento_eventos_recibo_id_fkey"
            columns: ["recibo_id"]
            isOneToOne: true
            referencedRelation: "documentos_recebimento"
            referencedColumns: ["id"]
          },
        ]
      }
      recibos_descarga_cliente: {
        Row: {
          cancelado: boolean
          cancelado_motivo: string | null
          cliente: string
          cobrado_em: string | null
          comprovante_path: string | null
          created_at: string
          created_by: string
          created_by_nome: string
          data_descarga: string
          fatura_numero: string
          id: string
          leitura: NonNullable<Json>
          numero: number
          observacao: string
          recebido_em: string | null
          situacao: string
          updated_at: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          cancelado?: boolean
          cancelado_motivo?: string | null
          cliente?: string
          cobrado_em?: string | null
          comprovante_path?: string | null
          created_at?: string
          created_by: string
          created_by_nome?: string
          data_descarga: string
          fatura_numero?: string
          id?: string
          leitura?: NonNullable<Json>
          numero?: never
          observacao?: string
          recebido_em?: string | null
          situacao?: string
          updated_at?: string
          valor: number
        }
        Update: {
          cancelado?: boolean
          cancelado_motivo?: string | null
          cliente?: string
          cobrado_em?: string | null
          comprovante_path?: string | null
          created_at?: string
          created_by?: string
          created_by_nome?: string
          data_descarga?: string
          fatura_numero?: string
          id?: string
          leitura?: NonNullable<Json>
          numero?: never
          observacao?: string
          recebido_em?: string | null
          situacao?: string
          updated_at?: string
          valor?: number
        }
        Relationships: []
      }
      relatorio_ocorrencia_vinculos: {
        Row: {
          ocorrencia_id: string
          relatorio_id: string
        }
        ComputedFields: never
        Insert: {
          ocorrencia_id: string
          relatorio_id: string
        }
        Update: {
          ocorrencia_id?: string
          relatorio_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "relatorio_ocorrencia_vinculos_ocorrencia_id_fkey"
            columns: ["ocorrencia_id"]
            isOneToOne: false
            referencedRelation: "ocorrencias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "relatorio_ocorrencia_vinculos_relatorio_id_fkey"
            columns: ["relatorio_id"]
            isOneToOne: false
            referencedRelation: "relatorios_ocorrencias_recebimento"
            referencedColumns: ["id"]
          },
        ]
      }
      relatorios_ocorrencias_recebimento: {
        Row: {
          carga_entrada_id: string
          created_at: string
          dados: NonNullable<Json>
          id: string
          registrado_por: string | null
          registrado_por_nome: string | null
        }
        ComputedFields: never
        Insert: {
          carga_entrada_id: string
          created_at?: string
          dados: NonNullable<Json>
          id?: string
          registrado_por?: string | null
          registrado_por_nome?: string | null
        }
        Update: {
          carga_entrada_id?: string
          created_at?: string
          dados?: NonNullable<Json>
          id?: string
          registrado_por?: string | null
          registrado_por_nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "relatorios_ocorrencias_recebimento_carga_entrada_id_fkey"
            columns: ["carga_entrada_id"]
            isOneToOne: false
            referencedRelation: "cargas_entrada"
            referencedColumns: ["id"]
          },
        ]
      }
      romaneios: {
        Row: {
          created_at: string
          created_by: string | null
          created_by_nome: string | null
          data: string
          faturado_em: string | null
          faturado_por: string | null
          faturado_por_nome: string | null
          finalizado_em: string | null
          finalizado_por: string | null
          finalizado_por_nome: string | null
          fornecedor: string
          id: string
          numero: string
          observacoes: string
          rascunho: NonNullable<Json>
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          created_by_nome?: string | null
          data?: string
          faturado_em?: string | null
          faturado_por?: string | null
          faturado_por_nome?: string | null
          finalizado_em?: string | null
          finalizado_por?: string | null
          finalizado_por_nome?: string | null
          fornecedor?: string
          id?: string
          numero: string
          observacoes?: string
          rascunho?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          created_by_nome?: string | null
          data?: string
          faturado_em?: string | null
          faturado_por?: string | null
          faturado_por_nome?: string | null
          finalizado_em?: string | null
          finalizado_por?: string | null
          finalizado_por_nome?: string | null
          fornecedor?: string
          id?: string
          numero?: string
          observacoes?: string
          rascunho?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      tabelas_frete: {
        Row: {
          ativo: boolean
          created_at: string
          criado_por: string | null
          fim: string | null
          fornecedor_id: string
          id: string
          inicio: string
          nome: string
          regras: NonNullable<Json>
          versao: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          fim?: string | null
          fornecedor_id: string
          id?: string
          inicio: string
          nome: string
          regras: NonNullable<Json>
          versao?: number
        }
        Update: {
          ativo?: boolean
          created_at?: string
          criado_por?: string | null
          fim?: string | null
          fornecedor_id?: string
          id?: string
          inicio?: string
          nome?: string
          regras?: NonNullable<Json>
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "tabelas_frete_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      veiculos: {
        Row: {
          ano: number | null
          capacidade_kg: number
          created_at: string
          id: string
          marca: string
          modelo: string
          motorista_id: string | null
          observacoes: string | null
          placa: string
          situacao: Database["public"]["Enums"]["veiculo_situacao"]
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ano?: number | null
          capacidade_kg?: number
          created_at?: string
          id?: string
          marca?: string
          modelo?: string
          motorista_id?: string | null
          observacoes?: string | null
          placa: string
          situacao?: Database["public"]["Enums"]["veiculo_situacao"]
          tipo?: string
          updated_at?: string
        }
        Update: {
          ano?: number | null
          capacidade_kg?: number
          created_at?: string
          id?: string
          marca?: string
          modelo?: string
          motorista_id?: string | null
          observacoes?: string | null
          placa?: string
          situacao?: Database["public"]["Enums"]["veiculo_situacao"]
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "veiculos_motorista_id_fkey"
            columns: ["motorista_id"]
            isOneToOne: false
            referencedRelation: "motoristas"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      adicionar_rota_entrega: {
        Args: {
          _carga: string
          _confirmar_em_rota?: boolean
          _data: string
          _motorista: string
          _notas: string[]
          _obs: string
          _veiculo: string
        }
        Returns: Json
      }
      agrupar_notas_entrada: {
        Args: { _carga: string; _notas: string[] }
        Returns: string
      }
      agrupar_notas_entrada_por_cliente: {
        Args: { _carga: string }
        Returns: number
      }
      ajustar_parametros_frete: {
        Args: {
          _cidade: string
          _motivo?: string
          _nota: string
          _peso: number
          _tabela?: string
          _uf: string
        }
        Returns: string
      }
      alocar_devolucao: {
        Args: {
          _item: string
          _local?: string
          _numero: number
          _quantidade: number
        }
        Returns: string
      }
      alterar_situacao_carga: {
        Args: { _acao: string; _id: string; _motivo: string; _tipo: string }
        Returns: Json
      }
      anexar_comprovante_coleta: {
        Args: { _id: string; _path: string }
        Returns: undefined
      }
      apelidos_clientes: {
        Args: { _cnpjs: string[] }
        Returns: {
          apelido: string
          cnpj: string
        }[]
      }
      aplicar_frete_banzeiro: {
        Args: { _financeiros: string[]; _valor_volume: number }
        Returns: undefined
      }
      aprovar_comprovante: {
        Args: { _data_entrega: string; _id: string; _nota: string }
        Returns: string
      }
      atribuir_foto_recibo_descarga: {
        Args: { _dados: Json; _foto: string; _id: string }
        Returns: string
      }
      atualizar_foto_canhoto: {
        Args: { _anterior: string; _id: string; _motivo: string; _path: string }
        Returns: string
      }
      atualizar_recibo_descarga_cliente: {
        Args: {
          _data?: string
          _fatura?: string
          _id: string
          _motivo?: string
          _situacao: string
        }
        Returns: undefined
      }
      baixa_direta_entrega: {
        Args: {
          _data: string
          _motorista?: string
          _nota: string
          _obs?: string
          _path?: string
          _veiculo?: string
        }
        Returns: string
      }
      calcular_descarga: { Args: { _linhas: Json }; Returns: Json }
      cancelar_cobranca: {
        Args: { _id: string; _motivo: string }
        Returns: undefined
      }
      confirmar_chegada: {
        Args: {
          _carga: string
          _notas: string[]
          _obs: string
          _quando: string
        }
        Returns: Database["public"]["Enums"]["entrada_status"]
      }
      corrigir_documento_transporte: {
        Args: { _documento: string; _numero: string; _tipo: string }
        Returns: number
      }
      criar_devolucao_manual: { Args: { _dados: Json }; Returns: string }
      definir_frete_manual: {
        Args: { _motivo?: string; _nota: string; _valor: number }
        Returns: number
      }
      definir_pallets_nota: {
        Args: {
          _descarga: number
          _nota: string
          _pallets: number
          _valor_pallet: number
        }
        Returns: number
      }
      definir_parametros_pallet: {
        Args: {
          _fornecedor: string
          _valor_carrada: number
          _valor_pallet: number
        }
        Returns: undefined
      }
      definir_previsao_entrega: {
        Args: { _data: string; _ids: string[]; _obs: string }
        Returns: number
      }
      definir_refatura_nota: {
        Args: { _aguardando: boolean; _nota: string }
        Returns: undefined
      }
      definir_servico_nota: {
        Args: { _campo: string; _nota: string; _valor: number }
        Returns: undefined
      }
      desagrupar_notas_entrada: {
        Args: { _carga: string; _notas: string[] }
        Returns: number
      }
      descartar_foto_recibo_descarga: {
        Args: { _foto: string; _motivo: string }
        Returns: undefined
      }
      desfazer_recusa_nota: {
        Args: { _motivo: string; _nota: string }
        Returns: undefined
      }
      desvincular_documento_transporte: {
        Args: { _nota: string }
        Returns: undefined
      }
      editar_carga_saida: {
        Args: {
          _data: string
          _id: string
          _motorista: string
          _obs: string
          _veiculo: string
        }
        Returns: Json
      }
      editar_nota_entrada_servidor: {
        Args: {
          _autor: string
          _carga: string
          _dados: Json
          _esperado: string
          _motivo: string
          _nota: string
        }
        Returns: string
      }
      editar_produto_ocorrencia: {
        Args: {
          _descricao: string
          _excluir?: boolean
          _id: string
          _item: string
          _motivo: string
          _quantidade: number
          _tipo: Database["public"]["Enums"]["ocorrencia_tipo"]
          _unidade: string
        }
        Returns: undefined
      }
      enviar_cobranca: {
        Args: { _data: string; _financeiros: string[]; _obs: string }
        Returns: string
      }
      enviar_cobranca_banzeiro: {
        Args: { _data: string; _financeiros: string[]; _obs: string }
        Returns: string
      }
      enviar_cobranca_caruplast: {
        Args: {
          _carretas: number
          _data: string
          _financeiros: string[]
          _obs: string
          _paletes: number
          _paletes_madeira: number
          _tocos: number
          _total_esperado: number
          _trucks: number
        }
        Returns: string
      }
      enviar_cobranca_far_linhares: {
        Args: {
          _boleto_numero: string
          _boleto_vencimento: string
          _data: string
          _financeiros: string[]
          _obs: string
        }
        Returns: string
      }
      enviar_cobranca_lopes: {
        Args: { _data: string; _financeiros: string[]; _obs: string }
        Returns: string
      }
      enviar_cobranca_lopes_boleto: {
        Args: {
          _boleto_numero: string
          _boleto_vencimento: string
          _data: string
          _financeiros: string[]
          _obs: string
        }
        Returns: string
      }
      enviar_cobranca_norsal: {
        Args: { _data: string; _financeiros: string[]; _obs: string }
        Returns: string
      }
      enviar_cobranca_pallet: {
        Args: {
          _carrada: number
          _data: string
          _financeiros: string[]
          _obs: string
        }
        Returns: string
      }
      enviar_cobranca_paqueta: {
        Args: {
          _boleto_numero: string
          _boleto_vencimento: string
          _data: string
          _financeiros: string[]
          _obs: string
          _titulo: string
        }
        Returns: string
      }
      enviar_cobranca_rancheiro: {
        Args: {
          _boleto_numero: string
          _boleto_vencimento: string
          _data: string
          _financeiros: string[]
          _obs: string
        }
        Returns: string
      }
      enviar_cobranca_titulo: {
        Args: {
          _data: string
          _financeiros: string[]
          _obs: string
          _titulo: string
        }
        Returns: string
      }
      enviar_cobranca_urbano_formosa: {
        Args: {
          _boleto_numero: string
          _boleto_vencimento: string
          _data: string
          _financeiros: string[]
          _obs: string
        }
        Returns: string
      }
      enviar_cobranca_urbano_sao_gabriel: {
        Args: { _data: string; _financeiros: string[]; _obs: string }
        Returns: string
      }
      enviar_foto_recibo_descarga: {
        Args: { _id: string; _leitura?: Json; _obs?: string; _path: string }
        Returns: string
      }
      estornar_pagamento_cobranca: {
        Args: { _motivo: string; _pagamento: string }
        Returns: undefined
      }
      excluir_notas_entrada: {
        Args: { _carga: string; _motivo?: string; _notas: string[] }
        Returns: number
      }
      faturar_pedidos: {
        Args: {
          _completos: string[]
          _data_fisica: string
          _disponivel: boolean
          _notas: Json
          _vinculos: Json
        }
        Returns: Json
      }
      fechar_frete: {
        Args: {
          _ajuste?: number
          _estado: string
          _ids: string[]
          _motivo: string
        }
        Returns: undefined
      }
      gerenciar_acesso: {
        Args: {
          _motorista?: string
          _role: Database["public"]["Enums"]["app_role"]
          _status: string
          _user: string
        }
        Returns: undefined
      }
      inspecionar_carga: { Args: { _id: string; _tipo: string }; Returns: Json }
      liberar_notas_pedido: {
        Args: { _data: string; _notas: string[] }
        Returns: number
      }
      liberar_reserva_devolucao: { Args: { _id: string }; Returns: undefined }
      limitar_acesso: { Args: { _chave: string }; Returns: boolean }
      movimentar_devolucao: {
        Args: {
          _dados?: Json
          _item: string
          _operacao: string
          _quantidade: number
          _tipo: string
        }
        Returns: string
      }
      planejamento_enviar_separacao: {
        Args: {
          _data: string
          _id: string
          _layout: Json
          _motorista: string
          _obs: string
          _veiculo: string
        }
        Returns: Json
      }
      planejamento_excluir: { Args: { _id: string }; Returns: number }
      planejamento_juntar: {
        Args: { _destino: string; _origem: string }
        Returns: number
      }
      planejamento_remover_notas: {
        Args: { _notas: string[] }
        Returns: number
      }
      planejar_notas: {
        Args: {
          _fracionar?: boolean
          _notas: string[]
          _novo: Json
          _planejamento: string
        }
        Returns: string
      }
      portal_cargas: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          numero: number
          status: Database["public"]["Enums"]["carga_status"]
        }[]
      }
      prestar_contas_devolucao: { Args: { _id: string }; Returns: undefined }
      previa_exclusao_notas_entrada: {
        Args: { _carga: string; _notas: string[] }
        Returns: Json
      }
      quitar_documentos_cobranca: {
        Args: {
          _data: string
          _financeiros: string[]
          _obs: string
          _pedido: string
        }
        Returns: number
      }
      recalcular_frete: {
        Args: { _motivo: string; _nota: string }
        Returns: string
      }
      recalcular_fretes_calculados: {
        Args: { _fornecedor: string }
        Returns: Json
      }
      recalcular_fretes_pendentes: {
        Args: { _fornecedor: string }
        Returns: Json
      }
      recuperar_itens_xml: {
        Args: { _chave: string; _itens: Json; _nota: string }
        Returns: undefined
      }
      recusar_nota_carga: {
        Args: {
          _motivo: string
          _nota: string
          _obs?: string
          _path?: string
          _refatura?: boolean
        }
        Returns: Json
      }
      refaturar_nota: { Args: { _nota: string; _novas: Json }; Returns: Json }
      registrar_documento_escritorio: {
        Args: {
          _id: string
          _leitura?: Json
          _nota?: string
          _obs?: string
          _paths: string[]
          _tipo: string
        }
        Returns: string
      }
      registrar_pagamento_cobranca: {
        Args: {
          _cobranca: string
          _data: string
          _obs: string
          _path: string
          _valor: number
        }
        Returns: string
      }
      registrar_peso_devolucao: {
        Args: { _devolucao: string; _origem: string; _peso: number }
        Returns: Json
      }
      registrar_recibo_descarga_cliente: {
        Args: { _dados: Json; _id: string }
        Returns: string
      }
      rejeitar_comprovante: {
        Args: { _id: string; _motivo: string }
        Returns: undefined
      }
      remover_notas_carga_saida: {
        Args: { _carga: string; _motivo: string; _notas: string[] }
        Returns: number
      }
      reservar_devolucao: {
        Args: { _dados?: Json; _id: string; _item: string; _quantidade: number }
        Returns: string
      }
      retornar_nota_carga: {
        Args: { _carga: string; _motivo?: string; _nota: string }
        Returns: Json
      }
      reverter_aprovacao: {
        Args: { _id: string; _motivo: string }
        Returns: undefined
      }
      romaneio_cancelar: { Args: { _id: string }; Returns: undefined }
      romaneio_confirmar_faturamento: {
        Args: { _data_fisica: string; _disponivel: boolean; _id: string }
        Returns: Json
      }
      romaneio_criar: {
        Args: { _dados: Json; _notas: string[] }
        Returns: string
      }
      romaneio_editar: {
        Args: { _dados: Json; _id: string }
        Returns: undefined
      }
      romaneio_finalizar: { Args: { _id: string }; Returns: undefined }
      romaneio_mover_notas: {
        Args: { _destino: string; _notas: string[] }
        Returns: number
      }
      romaneio_salvar: {
        Args: { _dados: Json; _id: string; _pedidos: string[] }
        Returns: string
      }
      salvar_mapa_carga: {
        Args: { _dados: Json; _id: string }
        Returns: undefined
      }
      simular_frete: {
        Args: { _km?: number; _peso: number; _regras: Json; _valor: number }
        Returns: Json
      }
      simular_frete_cidade: {
        Args: { _cidade: string; _peso: number; _regras: Json; _valor: number }
        Returns: Json
      }
      tratar_devolucao: {
        Args: { _dados: Json; _documento: string }
        Returns: string
      }
      triar_documento: {
        Args: {
          _carga?: string
          _entrega?: string
          _id: string
          _nota?: string
          _obs: string
          _situacao: string
          _tipo: string
        }
        Returns: undefined
      }
      vincular_devolucao_nota: {
        Args: { _devolucao: string; _nota: string }
        Returns: undefined
      }
      vincular_documento_transporte: {
        Args: {
          _notas: string[]
          _numero: string
          _substituir?: boolean
          _tipo: string
        }
        Returns: number
      }
    }
    Enums: {
      agendamento_status:
        | "nao_solicitado"
        | "solicitado"
        | "aguardando_confirmacao"
        | "confirmado"
        | "reagendado"
        | "cancelado"
      app_role:
        | "administrador"
        | "operacional"
        | "consulta"
        | "motorista"
        | "conferente"
        | "financeiro"
      carga_status: "separacao" | "carregamento" | "em_rota" | "finalizada"
      entrada_status:
        | "prevista"
        | "em_transito"
        | "recebida_parcial"
        | "recebida"
        | "cancelada"
      entrega_resultado: "entregue" | "nao_entregue" | "devolvida"
      motorista_situacao: "disponivel" | "em_viagem" | "ferias" | "afastado"
      nota_status:
        | "disponivel"
        | "separacao"
        | "carregamento"
        | "em_rota"
        | "entregue"
        | "nao_entregue"
        | "devolvida"
      ocorrencia_status: "aberta" | "em_analise" | "resolvida"
      ocorrencia_tipo:
        | "falta"
        | "avaria"
        | "sobra"
        | "divergencia_volumes"
        | "outros"
        | "produto_vencido"
        | "produto_recusado"
        | "entrega_nao_realizada"
        | "devolucao"
        | "lacre_violado"
        | "divergencia_documental"
        | "produto_proximo_vencimento"
        | "divergencia_valor_item"
      recebimento_cliente_status:
        | "aguardando_entrada"
        | "entrada_realizada"
        | "entrada_recusada"
      veiculo_situacao: "disponivel" | "em_rota" | "manutencao" | "inativo"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      agendamento_status: [
        "nao_solicitado",
        "solicitado",
        "aguardando_confirmacao",
        "confirmado",
        "reagendado",
        "cancelado",
      ],
      app_role: [
        "administrador",
        "operacional",
        "consulta",
        "motorista",
        "conferente",
        "financeiro",
      ],
      carga_status: ["separacao", "carregamento", "em_rota", "finalizada"],
      entrada_status: [
        "prevista",
        "em_transito",
        "recebida_parcial",
        "recebida",
        "cancelada",
      ],
      entrega_resultado: ["entregue", "nao_entregue", "devolvida"],
      motorista_situacao: ["disponivel", "em_viagem", "ferias", "afastado"],
      nota_status: [
        "disponivel",
        "separacao",
        "carregamento",
        "em_rota",
        "entregue",
        "nao_entregue",
        "devolvida",
      ],
      ocorrencia_status: ["aberta", "em_analise", "resolvida"],
      ocorrencia_tipo: [
        "falta",
        "avaria",
        "sobra",
        "divergencia_volumes",
        "outros",
        "produto_vencido",
        "produto_recusado",
        "entrega_nao_realizada",
        "devolucao",
        "lacre_violado",
        "divergencia_documental",
        "produto_proximo_vencimento",
        "divergencia_valor_item",
      ],
      recebimento_cliente_status: [
        "aguardando_entrada",
        "entrada_realizada",
        "entrada_recusada",
      ],
      veiculo_situacao: ["disponivel", "em_rota", "manutencao", "inativo"],
    },
  },
} as const
