/* oxlint-disable unicorn/no-abusive-eslint-disable */
/* oxlint-disable */
/* eslint-disable */
export type { GeneratedModelsBySurface } from "@lovable.dev/ai-gateway";

declare namespace ModelContract_cd62f9d5ea30935d {
export type paths = Record<string, never>;
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        ChatCompletionAllowedTools: {
            mode: "auto" | "required";
            tools: {
                [key: string]: unknown;
            }[];
        };
        ChatCompletionAllowedToolsChoice: {
            allowed_tools: components["schemas"]["ChatCompletionAllowedTools"];
            type: "allowed_tools";
        };
        ChatCompletionFunctionCallOption: {
            name: string;
        };
        ChatCompletionFunctions: {
            name: string;
            parameters?: components["schemas"]["FunctionParameters"];
        };
        ChatCompletionMessageCustomToolCall: {
            custom: {
                input: string;
                name: string;
            };
            id: string;
            type: "custom";
        };
        ChatCompletionMessageToolCall: {
            function: {
                arguments: string;
                name: string;
            };
            id: string;
            type: "function";
        };
        ChatCompletionMessageToolCalls: (components["schemas"]["ChatCompletionMessageToolCall"] | components["schemas"]["ChatCompletionMessageCustomToolCall"])[];
        ChatCompletionNamedToolChoice: {
            function: {
                name: string;
            };
            type: "function";
        };
        ChatCompletionNamedToolChoiceCustom: {
            custom: {
                name: string;
            };
            type: "custom";
        };
        ChatCompletionRequestAssistantMessage: {
            audio?: {
                id: string;
            } | null;
            content?: (string | components["schemas"]["ChatCompletionRequestAssistantMessageContentPart"][]) | null;
            function_call?: {
                arguments: string;
                name: string;
            } | null;
            name?: string;
            refusal?: string | null;
            role: "assistant";
            tool_calls?: components["schemas"]["ChatCompletionMessageToolCalls"];
        };
        ChatCompletionRequestAssistantMessageContentPart: components["schemas"]["ChatCompletionRequestMessageContentPartText"] | components["schemas"]["ChatCompletionRequestMessageContentPartRefusal"];
        ChatCompletionRequestDeveloperMessage: {
            content: string | components["schemas"]["ChatCompletionRequestMessageContentPartText"][];
            name?: string;
            role: "developer";
        };
        ChatCompletionRequestFunctionMessage: {
            content: string | null;
            name: string;
            role: "function";
        };
        ChatCompletionRequestMessage: components["schemas"]["ChatCompletionRequestDeveloperMessage"] | components["schemas"]["ChatCompletionRequestSystemMessage"] | components["schemas"]["ChatCompletionRequestUserMessage"] | components["schemas"]["ChatCompletionRequestAssistantMessage"] | components["schemas"]["ChatCompletionRequestToolMessage"] | components["schemas"]["ChatCompletionRequestFunctionMessage"];
        ChatCompletionRequestMessageContentPartAudio: {
            input_audio: {
                data: string;
                format: "wav" | "mp3";
            };
            prompt_cache_breakpoint?: components["schemas"]["PromptCacheBreakpointParam"];
            type: "input_audio";
        };
        ChatCompletionRequestMessageContentPartFile: {
            file: {
                file_data?: string;
                file_id?: string;
                filename?: string;
            };
            prompt_cache_breakpoint?: components["schemas"]["PromptCacheBreakpointParam"];
            type: "file";
        };
        ChatCompletionRequestMessageContentPartImage: {
            image_url: {
                detail?: "auto" | "low" | "high" | "original";
                url: string;
            };
            prompt_cache_breakpoint?: components["schemas"]["PromptCacheBreakpointParam"];
            type: "image_url";
        };
        ChatCompletionRequestMessageContentPartRefusal: {
            refusal: string;
            type: "refusal";
        };
        ChatCompletionRequestMessageContentPartText: {
            prompt_cache_breakpoint?: components["schemas"]["PromptCacheBreakpointParam"];
            text: string;
            type: "text";
        };
        ChatCompletionRequestMessageContentPartVideo: {
            type: "video_url";
            video_url: {
                url: string;
            };
        };
        ChatCompletionRequestSystemMessage: {
            content: string | components["schemas"]["ChatCompletionRequestSystemMessageContentPart"][];
            name?: string;
            role: "system";
        };
        ChatCompletionRequestSystemMessageContentPart: components["schemas"]["ChatCompletionRequestMessageContentPartText"];
        ChatCompletionRequestToolMessage: {
            content: string | components["schemas"]["ChatCompletionRequestToolMessageContentPart"][];
            role: "tool";
            tool_call_id: string;
        };
        ChatCompletionRequestToolMessageContentPart: components["schemas"]["ChatCompletionRequestMessageContentPartText"];
        ChatCompletionRequestUserMessage: {
            content: string | components["schemas"]["ChatCompletionRequestUserMessageContentPart"][];
            name?: string;
            role: "user";
        };
        ChatCompletionRequestUserMessageContentPart: components["schemas"]["ChatCompletionRequestMessageContentPartText"] | components["schemas"]["ChatCompletionRequestMessageContentPartImage"] | components["schemas"]["ChatCompletionRequestMessageContentPartAudio"] | components["schemas"]["ChatCompletionRequestMessageContentPartFile"] | components["schemas"]["ChatCompletionRequestMessageContentPartVideo"];
        ChatCompletionStreamOptions: {
            include_obfuscation?: boolean;
            include_usage?: boolean;
        } | null;
        ChatCompletionTool: {
            function: components["schemas"]["FunctionObject"];
            type: "function";
        };
        ChatCompletionToolChoiceOption: ("none" | "auto" | "required") | components["schemas"]["ChatCompletionAllowedToolsChoice"] | components["schemas"]["ChatCompletionNamedToolChoice"] | components["schemas"]["ChatCompletionNamedToolChoiceCustom"];
        ChatEvent: components["schemas"]["Output_CreateChatCompletionStreamResponse"] | components["schemas"]["GatewayErrorResponse"];
        ChatRequest: {
            audio?: never;
            frequency_penalty?: number | null;
            function_call?: ("none" | "auto") | components["schemas"]["ChatCompletionFunctionCallOption"];
            functions?: components["schemas"]["ChatCompletionFunctions"][];
            logit_bias?: {
                [key: string]: number;
            } | null;
            logprobs?: boolean | null;
            max_completion_tokens?: number | null;
            max_tokens?: number | null;
            messages: components["schemas"]["ChatCompletionRequestMessage"][];
            metadata?: components["schemas"]["Metadata"];
            modalities?: "text"[] | null;
            model: "google/gemini-3.8-flash";
            moderation?: components["schemas"]["ModerationParam"] | null;
            n?: number | null;
            parallel_tool_calls?: components["schemas"]["ParallelToolCalls"];
            prediction?: components["schemas"]["PredictionContent"] | null;
            presence_penalty?: number | null;
            prompt_cache_key?: string | null;
            prompt_cache_options?: components["schemas"]["PromptCacheOptionsParam"];
            reasoning?: {
                effort?: string;
                enabled?: boolean;
                exclude?: boolean;
                max_tokens?: number;
            };
            reasoning_effort?: components["schemas"]["ReasoningEffort"];
            response_format?: components["schemas"]["ResponseFormatText"] | components["schemas"]["ResponseFormatJsonSchema"] | components["schemas"]["ResponseFormatJsonObject"];
            safety_identifier?: string | null;
            seed?: number | null;
            service_tier?: components["schemas"]["ServiceTier"];
            stop?: components["schemas"]["StopConfiguration"];
            stream?: boolean | null;
            stream_options?: components["schemas"]["ChatCompletionStreamOptions"];
            temperature?: number | null;
            tool_choice?: components["schemas"]["ChatCompletionToolChoiceOption"];
            tools?: (components["schemas"]["ChatCompletionTool"] | components["schemas"]["CustomToolChatCompletions"])[];
            top_logprobs?: number | null;
            top_p?: number | null;
            user?: string | null;
            verbosity?: components["schemas"]["Verbosity"];
            web_search_options?: {
                search_context_size?: components["schemas"]["WebSearchContextSize"];
                user_location?: {
                    approximate: components["schemas"]["WebSearchLocation"];
                    type: "approximate";
                } | null;
            };
        };
        ChatResponse: components["schemas"]["Output_CreateChatCompletionResponse"];
        CustomToolChatCompletions: {
            custom: {
                format?: {
                    type: "text";
                } | {
                    grammar: {
                        definition: string;
                        syntax: "lark" | "regex";
                    };
                    type: "grammar";
                };
                name: string;
            };
            type: "custom";
        };
        FunctionObject: {
            name: string;
            parameters?: components["schemas"]["FunctionParameters"];
            strict?: boolean | null;
        };
        FunctionParameters: {
            [key: string]: unknown;
        };
        GatewayErrorResponse: {
            error: {
                code?: string | null;
                message: string;
                metadata?: {
                    provider_name?: unknown;
                    raw?: unknown;
                };
                param?: unknown;
                type?: string;
            };
            usage?: {
                [key: string]: unknown;
            };
        };
        Metadata: {
            [key: string]: string;
        } | null;
        ModerationConfigParam: {
            mode: components["schemas"]["ModerationMode"];
        };
        ModerationMode: "score" | "block";
        ModerationParam: {
            model: string;
            policy?: components["schemas"]["ModerationPolicyParam"] | null;
        };
        ModerationPolicyParam: {
            input?: components["schemas"]["ModerationConfigParam"] | null;
            output?: components["schemas"]["ModerationConfigParam"] | null;
        };
        Output_ChatCompletionMessageCustomToolCall: {
            custom: {
                input: string;
                name: string;
            };
            id: string;
            type: "custom";
        };
        Output_ChatCompletionMessageToolCall: {
            function: {
                arguments: string;
                name: string;
            };
            id: string;
            type: "function";
        };
        Output_ChatCompletionMessageToolCallChunk: {
            function?: {
                arguments?: string;
                name?: string;
            };
            id?: string;
            index: number;
            type?: "function";
        };
        Output_ChatCompletionMessageToolCalls: (components["schemas"]["Output_ChatCompletionMessageToolCall"] | components["schemas"]["Output_ChatCompletionMessageCustomToolCall"])[];
        Output_ChatCompletionModeration: {
            input: components["schemas"]["Output_ChatCompletionModerationResults"] | components["schemas"]["Output_ChatCompletionModerationError"];
            output: components["schemas"]["Output_ChatCompletionModerationResults"] | components["schemas"]["Output_ChatCompletionModerationError"];
        };
        Output_ChatCompletionModerationError: {
            code: string;
            message: string;
            type: "error";
        };
        Output_ChatCompletionModerationResults: {
            model: string;
            results: components["schemas"]["Output_ModerationResultBody"][];
            type: "moderation_results";
        };
        Output_ChatCompletionResponseMessage: {
            annotations?: {
                type: "url_citation";
                url_citation: {
                    end_index: number;
                    start_index: number;
                    title: string;
                    url: string;
                };
            }[];
            audio?: {
                data: string;
                expires_at: number;
                id: string;
                transcript: string;
            } | null;
            content: string | null;
            function_call?: {
                arguments: string;
                name: string;
            } | null;
            images?: {
                image_url: {
                    url: string;
                };
                type: "image_url";
            }[];
            reasoning?: string | null;
            reasoning_details?: {
                data?: string;
                format?: string;
                id?: string;
                index: number;
                signature?: string;
                text?: string;
                type: string;
            }[];
            refusal?: string | null;
            role: "assistant";
            tool_calls?: components["schemas"]["Output_ChatCompletionMessageToolCalls"] | null;
        };
        Output_ChatCompletionStreamResponseDelta: {
            content?: string | null;
            function_call?: {
                arguments?: string;
                name?: string;
            };
            images?: {
                image_url: {
                    url: string;
                };
                type: "image_url";
            }[];
            reasoning?: string | null;
            reasoning_details?: {
                data?: string;
                format?: string;
                id?: string;
                index: number;
                signature?: string;
                text?: string;
                type: string;
            }[];
            refusal?: string | null;
            role?: "developer" | "system" | "user" | "assistant" | "tool";
            tool_calls?: components["schemas"]["Output_ChatCompletionMessageToolCallChunk"][];
        };
        Output_ChatCompletionTokenLogprob: {
            bytes: number[] | null;
            logprob: number;
            token: string;
            top_logprobs: {
                bytes: number[] | null;
                logprob: number;
                token: string;
            }[];
        };
        Output_CompletionUsage: {
            completion_tokens: number;
            completion_tokens_details?: {
                accepted_prediction_tokens?: number;
                audio_tokens?: number;
                image_tokens?: number;
                reasoning_tokens?: number;
                rejected_prediction_tokens?: number;
                text_tokens?: number;
            };
            prompt_tokens: number;
            prompt_tokens_details?: {
                audio_tokens?: number;
                cache_write_tokens?: number;
                cached_tokens?: number;
                image_tokens?: number;
                text_tokens?: number;
                video_tokens?: number;
            };
            total_tokens: number;
        };
        Output_CreateChatCompletionResponse: {
            choices: {
                finish_reason: "stop" | "length" | "tool_calls" | "content_filter" | "function_call" | "no_content" | "error";
                index: number;
                logprobs?: {
                    content: components["schemas"]["Output_ChatCompletionTokenLogprob"][] | null;
                    refusal: components["schemas"]["Output_ChatCompletionTokenLogprob"][] | null;
                } | null;
                message: components["schemas"]["Output_ChatCompletionResponseMessage"];
                native_finish_reason?: string | null;
            }[];
            created: number;
            id: string;
            metadata?: components["schemas"]["Output_Metadata"];
            model: string;
            moderation?: components["schemas"]["Output_ChatCompletionModeration"] | null;
            object: "chat.completion";
            service_tier?: components["schemas"]["Output_ServiceTier"];
            system_fingerprint?: string | null;
            usage?: components["schemas"]["Output_CompletionUsage"];
        };
        Output_CreateChatCompletionStreamResponse: {
            choices: {
                delta: components["schemas"]["Output_ChatCompletionStreamResponseDelta"];
                finish_reason: "stop" | "length" | "tool_calls" | "content_filter" | "function_call" | null | "no_content" | "error";
                index: number;
                logprobs?: {
                    content: components["schemas"]["Output_ChatCompletionTokenLogprob"][] | null;
                    refusal: components["schemas"]["Output_ChatCompletionTokenLogprob"][] | null;
                } | null;
                native_finish_reason?: string | null;
            }[];
            created: number;
            id: string;
            model: string;
            moderation?: components["schemas"]["Output_ChatCompletionModeration"] | null;
            obfuscation?: string;
            object: "chat.completion.chunk";
            service_tier?: components["schemas"]["Output_ServiceTier"];
            system_fingerprint?: string | null;
            usage?: components["schemas"]["Output_CompletionUsage"] | null;
        };
        Output_Metadata: {
            [key: string]: string;
        } | null;
        Output_ModerationInputType: "text" | "image";
        Output_ModerationResultBody: {
            categories: {
                [key: string]: boolean;
            };
            category_applied_input_types: {
                [key: string]: components["schemas"]["Output_ModerationInputType"][];
            };
            category_scores: {
                [key: string]: number;
            };
            flagged: boolean;
            model: string;
            type: "moderation_result";
        };
        Output_ServiceTier: ("auto" | "default" | "flex" | "scale" | "priority" | "fast") | null;
        ParallelToolCalls: boolean;
        PredictionContent: {
            content: string | components["schemas"]["ChatCompletionRequestMessageContentPartText"][];
            type: "content";
        };
        PromptCacheBreakpointParam: {
            mode: "explicit";
        };
        PromptCacheModeEnum: "implicit" | "explicit";
        PromptCacheOptionsParam: {
            mode?: components["schemas"]["PromptCacheModeEnum"];
            ttl?: components["schemas"]["PromptCacheTTLEnum"];
        };
        PromptCacheTTLEnum: "30m";
        ReasoningEffort: ("none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max") | null;
        ResponseFormatJsonObject: {
            type: "json_object";
        };
        ResponseFormatJsonSchema: {
            json_schema: {
                name: string;
                schema?: components["schemas"]["ResponseFormatJsonSchemaSchema"];
                strict?: boolean | null;
            };
            type: "json_schema";
        };
        ResponseFormatJsonSchemaSchema: {
            [key: string]: unknown;
        };
        ResponseFormatText: {
            type: "text";
        };
        ServiceTier: ("auto" | "default" | "flex" | "scale" | "priority" | "fast") | null;
        StopConfiguration: ((string | null) | string[]) | null;
        Verbosity: ("low" | "medium" | "high") | null;
        WebSearchContextSize: "low" | "medium" | "high";
        WebSearchLocation: {
            city?: string;
            country?: string;
            region?: string;
            timezone?: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;

}
declare namespace ModelContract_aa393677798a6e79 {
export type paths = Record<string, never>;
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        ChatCompletionAllowedTools: {
            mode: "auto" | "required";
            tools: {
                [key: string]: unknown;
            }[];
        };
        ChatCompletionAllowedToolsChoice: {
            allowed_tools: components["schemas"]["ChatCompletionAllowedTools"];
            type: "allowed_tools";
        };
        ChatCompletionFunctionCallOption: {
            name: string;
        };
        ChatCompletionFunctions: {
            name: string;
            parameters?: components["schemas"]["FunctionParameters"];
        };
        ChatCompletionMessageCustomToolCall: {
            custom: {
                input: string;
                name: string;
            };
            id: string;
            type: "custom";
        };
        ChatCompletionMessageToolCall: {
            function: {
                arguments: string;
                name: string;
            };
            id: string;
            type: "function";
        };
        ChatCompletionMessageToolCalls: (components["schemas"]["ChatCompletionMessageToolCall"] | components["schemas"]["ChatCompletionMessageCustomToolCall"])[];
        ChatCompletionNamedToolChoice: {
            function: {
                name: string;
            };
            type: "function";
        };
        ChatCompletionNamedToolChoiceCustom: {
            custom: {
                name: string;
            };
            type: "custom";
        };
        ChatCompletionRequestAssistantMessage: {
            audio?: {
                id: string;
            } | null;
            content?: (string | components["schemas"]["ChatCompletionRequestAssistantMessageContentPart"][]) | null;
            function_call?: {
                arguments: string;
                name: string;
            } | null;
            name?: string;
            refusal?: string | null;
            role: "assistant";
            tool_calls?: components["schemas"]["ChatCompletionMessageToolCalls"];
        };
        ChatCompletionRequestAssistantMessageContentPart: components["schemas"]["ChatCompletionRequestMessageContentPartText"] | components["schemas"]["ChatCompletionRequestMessageContentPartRefusal"];
        ChatCompletionRequestDeveloperMessage: {
            content: string | components["schemas"]["ChatCompletionRequestMessageContentPartText"][];
            name?: string;
            role: "developer";
        };
        ChatCompletionRequestFunctionMessage: {
            content: string | null;
            name: string;
            role: "function";
        };
        ChatCompletionRequestMessage: components["schemas"]["ChatCompletionRequestDeveloperMessage"] | components["schemas"]["ChatCompletionRequestSystemMessage"] | components["schemas"]["ChatCompletionRequestUserMessage"] | components["schemas"]["ChatCompletionRequestAssistantMessage"] | components["schemas"]["ChatCompletionRequestToolMessage"] | components["schemas"]["ChatCompletionRequestFunctionMessage"];
        ChatCompletionRequestMessageContentPartAudio: {
            input_audio: {
                data: string;
                format: "wav" | "mp3";
            };
            prompt_cache_breakpoint?: components["schemas"]["PromptCacheBreakpointParam"];
            type: "input_audio";
        };
        ChatCompletionRequestMessageContentPartFile: {
            file: {
                file_data?: string;
                file_id?: string;
                filename?: string;
            };
            prompt_cache_breakpoint?: components["schemas"]["PromptCacheBreakpointParam"];
            type: "file";
        };
        ChatCompletionRequestMessageContentPartImage: {
            image_url: {
                detail?: "auto" | "low" | "high" | "original";
                url: string;
            };
            prompt_cache_breakpoint?: components["schemas"]["PromptCacheBreakpointParam"];
            type: "image_url";
        };
        ChatCompletionRequestMessageContentPartRefusal: {
            refusal: string;
            type: "refusal";
        };
        ChatCompletionRequestMessageContentPartText: {
            prompt_cache_breakpoint?: components["schemas"]["PromptCacheBreakpointParam"];
            text: string;
            type: "text";
        };
        ChatCompletionRequestMessageContentPartVideo: {
            type: "video_url";
            video_url: {
                url: string;
            };
        };
        ChatCompletionRequestSystemMessage: {
            content: string | components["schemas"]["ChatCompletionRequestSystemMessageContentPart"][];
            name?: string;
            role: "system";
        };
        ChatCompletionRequestSystemMessageContentPart: components["schemas"]["ChatCompletionRequestMessageContentPartText"];
        ChatCompletionRequestToolMessage: {
            content: string | components["schemas"]["ChatCompletionRequestToolMessageContentPart"][];
            role: "tool";
            tool_call_id: string;
        };
        ChatCompletionRequestToolMessageContentPart: components["schemas"]["ChatCompletionRequestMessageContentPartText"];
        ChatCompletionRequestUserMessage: {
            content: string | components["schemas"]["ChatCompletionRequestUserMessageContentPart"][];
            name?: string;
            role: "user";
        };
        ChatCompletionRequestUserMessageContentPart: components["schemas"]["ChatCompletionRequestMessageContentPartText"] | components["schemas"]["ChatCompletionRequestMessageContentPartImage"] | components["schemas"]["ChatCompletionRequestMessageContentPartAudio"] | components["schemas"]["ChatCompletionRequestMessageContentPartFile"] | components["schemas"]["ChatCompletionRequestMessageContentPartVideo"];
        ChatCompletionStreamOptions: {
            include_obfuscation?: boolean;
            include_usage?: boolean;
        } | null;
        ChatCompletionTool: {
            function: components["schemas"]["FunctionObject"];
            type: "function";
        };
        ChatCompletionToolChoiceOption: ("none" | "auto" | "required") | components["schemas"]["ChatCompletionAllowedToolsChoice"] | components["schemas"]["ChatCompletionNamedToolChoice"] | components["schemas"]["ChatCompletionNamedToolChoiceCustom"];
        ChatEvent: components["schemas"]["Output_CreateChatCompletionStreamResponse"] | components["schemas"]["GatewayErrorResponse"];
        ChatRequest: {
            audio?: never;
            frequency_penalty?: number | null;
            function_call?: ("none" | "auto") | components["schemas"]["ChatCompletionFunctionCallOption"];
            functions?: components["schemas"]["ChatCompletionFunctions"][];
            logit_bias?: {
                [key: string]: number;
            } | null;
            logprobs?: boolean | null;
            max_completion_tokens?: number | null;
            max_tokens?: number | null;
            messages: components["schemas"]["ChatCompletionRequestMessage"][];
            metadata?: components["schemas"]["Metadata"];
            modalities?: "text"[] | null;
            model: "google/gemini-3.1-flash-lite";
            moderation?: components["schemas"]["ModerationParam"] | null;
            n?: number | null;
            parallel_tool_calls?: components["schemas"]["ParallelToolCalls"];
            prediction?: components["schemas"]["PredictionContent"] | null;
            presence_penalty?: number | null;
            prompt_cache_key?: string | null;
            prompt_cache_options?: components["schemas"]["PromptCacheOptionsParam"];
            reasoning?: {
                effort?: string;
                enabled?: boolean;
                exclude?: boolean;
                max_tokens?: number;
            };
            reasoning_effort?: components["schemas"]["ReasoningEffort"];
            response_format?: components["schemas"]["ResponseFormatText"] | components["schemas"]["ResponseFormatJsonSchema"] | components["schemas"]["ResponseFormatJsonObject"];
            safety_identifier?: string | null;
            seed?: number | null;
            service_tier?: components["schemas"]["ServiceTier"];
            stop?: components["schemas"]["StopConfiguration"];
            stream?: boolean | null;
            stream_options?: components["schemas"]["ChatCompletionStreamOptions"];
            temperature?: number | null;
            tool_choice?: components["schemas"]["ChatCompletionToolChoiceOption"];
            tools?: (components["schemas"]["ChatCompletionTool"] | components["schemas"]["CustomToolChatCompletions"])[];
            top_logprobs?: number | null;
            top_p?: number | null;
            user?: string | null;
            verbosity?: components["schemas"]["Verbosity"];
            web_search_options?: {
                search_context_size?: components["schemas"]["WebSearchContextSize"];
                user_location?: {
                    approximate: components["schemas"]["WebSearchLocation"];
                    type: "approximate";
                } | null;
            };
        };
        ChatResponse: components["schemas"]["Output_CreateChatCompletionResponse"];
        CustomToolChatCompletions: {
            custom: {
                format?: {
                    type: "text";
                } | {
                    grammar: {
                        definition: string;
                        syntax: "lark" | "regex";
                    };
                    type: "grammar";
                };
                name: string;
            };
            type: "custom";
        };
        FunctionObject: {
            name: string;
            parameters?: components["schemas"]["FunctionParameters"];
            strict?: boolean | null;
        };
        FunctionParameters: {
            [key: string]: unknown;
        };
        GatewayErrorResponse: {
            error: {
                code?: string | null;
                message: string;
                metadata?: {
                    provider_name?: unknown;
                    raw?: unknown;
                };
                param?: unknown;
                type?: string;
            };
            usage?: {
                [key: string]: unknown;
            };
        };
        Metadata: {
            [key: string]: string;
        } | null;
        ModerationConfigParam: {
            mode: components["schemas"]["ModerationMode"];
        };
        ModerationMode: "score" | "block";
        ModerationParam: {
            model: string;
            policy?: components["schemas"]["ModerationPolicyParam"] | null;
        };
        ModerationPolicyParam: {
            input?: components["schemas"]["ModerationConfigParam"] | null;
            output?: components["schemas"]["ModerationConfigParam"] | null;
        };
        Output_ChatCompletionMessageCustomToolCall: {
            custom: {
                input: string;
                name: string;
            };
            id: string;
            type: "custom";
        };
        Output_ChatCompletionMessageToolCall: {
            function: {
                arguments: string;
                name: string;
            };
            id: string;
            type: "function";
        };
        Output_ChatCompletionMessageToolCallChunk: {
            function?: {
                arguments?: string;
                name?: string;
            };
            id?: string;
            index: number;
            type?: "function";
        };
        Output_ChatCompletionMessageToolCalls: (components["schemas"]["Output_ChatCompletionMessageToolCall"] | components["schemas"]["Output_ChatCompletionMessageCustomToolCall"])[];
        Output_ChatCompletionModeration: {
            input: components["schemas"]["Output_ChatCompletionModerationResults"] | components["schemas"]["Output_ChatCompletionModerationError"];
            output: components["schemas"]["Output_ChatCompletionModerationResults"] | components["schemas"]["Output_ChatCompletionModerationError"];
        };
        Output_ChatCompletionModerationError: {
            code: string;
            message: string;
            type: "error";
        };
        Output_ChatCompletionModerationResults: {
            model: string;
            results: components["schemas"]["Output_ModerationResultBody"][];
            type: "moderation_results";
        };
        Output_ChatCompletionResponseMessage: {
            annotations?: {
                type: "url_citation";
                url_citation: {
                    end_index: number;
                    start_index: number;
                    title: string;
                    url: string;
                };
            }[];
            audio?: {
                data: string;
                expires_at: number;
                id: string;
                transcript: string;
            } | null;
            content: string | null;
            function_call?: {
                arguments: string;
                name: string;
            } | null;
            images?: {
                image_url: {
                    url: string;
                };
                type: "image_url";
            }[];
            reasoning?: string | null;
            reasoning_details?: {
                data?: string;
                format?: string;
                id?: string;
                index: number;
                signature?: string;
                text?: string;
                type: string;
            }[];
            refusal?: string | null;
            role: "assistant";
            tool_calls?: components["schemas"]["Output_ChatCompletionMessageToolCalls"] | null;
        };
        Output_ChatCompletionStreamResponseDelta: {
            content?: string | null;
            function_call?: {
                arguments?: string;
                name?: string;
            };
            images?: {
                image_url: {
                    url: string;
                };
                type: "image_url";
            }[];
            reasoning?: string | null;
            reasoning_details?: {
                data?: string;
                format?: string;
                id?: string;
                index: number;
                signature?: string;
                text?: string;
                type: string;
            }[];
            refusal?: string | null;
            role?: "developer" | "system" | "user" | "assistant" | "tool";
            tool_calls?: components["schemas"]["Output_ChatCompletionMessageToolCallChunk"][];
        };
        Output_ChatCompletionTokenLogprob: {
            bytes: number[] | null;
            logprob: number;
            token: string;
            top_logprobs: {
                bytes: number[] | null;
                logprob: number;
                token: string;
            }[];
        };
        Output_CompletionUsage: {
            completion_tokens: number;
            completion_tokens_details?: {
                accepted_prediction_tokens?: number;
                audio_tokens?: number;
                image_tokens?: number;
                reasoning_tokens?: number;
                rejected_prediction_tokens?: number;
                text_tokens?: number;
            };
            prompt_tokens: number;
            prompt_tokens_details?: {
                audio_tokens?: number;
                cache_write_tokens?: number;
                cached_tokens?: number;
                image_tokens?: number;
                text_tokens?: number;
                video_tokens?: number;
            };
            total_tokens: number;
        };
        Output_CreateChatCompletionResponse: {
            choices: {
                finish_reason: "stop" | "length" | "tool_calls" | "content_filter" | "function_call" | "no_content" | "error";
                index: number;
                logprobs?: {
                    content: components["schemas"]["Output_ChatCompletionTokenLogprob"][] | null;
                    refusal: components["schemas"]["Output_ChatCompletionTokenLogprob"][] | null;
                } | null;
                message: components["schemas"]["Output_ChatCompletionResponseMessage"];
                native_finish_reason?: string | null;
            }[];
            created: number;
            id: string;
            metadata?: components["schemas"]["Output_Metadata"];
            model: string;
            moderation?: components["schemas"]["Output_ChatCompletionModeration"] | null;
            object: "chat.completion";
            service_tier?: components["schemas"]["Output_ServiceTier"];
            system_fingerprint?: string | null;
            usage?: components["schemas"]["Output_CompletionUsage"];
        };
        Output_CreateChatCompletionStreamResponse: {
            choices: {
                delta: components["schemas"]["Output_ChatCompletionStreamResponseDelta"];
                finish_reason: "stop" | "length" | "tool_calls" | "content_filter" | "function_call" | null | "no_content" | "error";
                index: number;
                logprobs?: {
                    content: components["schemas"]["Output_ChatCompletionTokenLogprob"][] | null;
                    refusal: components["schemas"]["Output_ChatCompletionTokenLogprob"][] | null;
                } | null;
                native_finish_reason?: string | null;
            }[];
            created: number;
            id: string;
            model: string;
            moderation?: components["schemas"]["Output_ChatCompletionModeration"] | null;
            obfuscation?: string;
            object: "chat.completion.chunk";
            service_tier?: components["schemas"]["Output_ServiceTier"];
            system_fingerprint?: string | null;
            usage?: components["schemas"]["Output_CompletionUsage"] | null;
        };
        Output_Metadata: {
            [key: string]: string;
        } | null;
        Output_ModerationInputType: "text" | "image";
        Output_ModerationResultBody: {
            categories: {
                [key: string]: boolean;
            };
            category_applied_input_types: {
                [key: string]: components["schemas"]["Output_ModerationInputType"][];
            };
            category_scores: {
                [key: string]: number;
            };
            flagged: boolean;
            model: string;
            type: "moderation_result";
        };
        Output_ServiceTier: ("auto" | "default" | "flex" | "scale" | "priority" | "fast") | null;
        ParallelToolCalls: boolean;
        PredictionContent: {
            content: string | components["schemas"]["ChatCompletionRequestMessageContentPartText"][];
            type: "content";
        };
        PromptCacheBreakpointParam: {
            mode: "explicit";
        };
        PromptCacheModeEnum: "implicit" | "explicit";
        PromptCacheOptionsParam: {
            mode?: components["schemas"]["PromptCacheModeEnum"];
            ttl?: components["schemas"]["PromptCacheTTLEnum"];
        };
        PromptCacheTTLEnum: "30m";
        ReasoningEffort: ("none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max") | null;
        ResponseFormatJsonObject: {
            type: "json_object";
        };
        ResponseFormatJsonSchema: {
            json_schema: {
                name: string;
                schema?: components["schemas"]["ResponseFormatJsonSchemaSchema"];
                strict?: boolean | null;
            };
            type: "json_schema";
        };
        ResponseFormatJsonSchemaSchema: {
            [key: string]: unknown;
        };
        ResponseFormatText: {
            type: "text";
        };
        ServiceTier: ("auto" | "default" | "flex" | "scale" | "priority" | "fast") | null;
        StopConfiguration: ((string | null) | string[]) | null;
        Verbosity: ("low" | "medium" | "high") | null;
        WebSearchContextSize: "low" | "medium" | "high";
        WebSearchLocation: {
            city?: string;
            country?: string;
            region?: string;
            timezone?: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;

}
declare namespace ModelContract_962e7b87ec69a9e3 {
export type paths = Record<string, never>;
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        ChatCompletionAllowedTools: {
            mode: "auto" | "required";
            tools: {
                [key: string]: unknown;
            }[];
        };
        ChatCompletionAllowedToolsChoice: {
            allowed_tools: components["schemas"]["ChatCompletionAllowedTools"];
            type: "allowed_tools";
        };
        ChatCompletionFunctionCallOption: {
            name: string;
        };
        ChatCompletionFunctions: {
            name: string;
            parameters?: components["schemas"]["FunctionParameters"];
        };
        ChatCompletionMessageCustomToolCall: {
            custom: {
                input: string;
                name: string;
            };
            id: string;
            type: "custom";
        };
        ChatCompletionMessageToolCall: {
            function: {
                arguments: string;
                name: string;
            };
            id: string;
            type: "function";
        };
        ChatCompletionMessageToolCalls: (components["schemas"]["ChatCompletionMessageToolCall"] | components["schemas"]["ChatCompletionMessageCustomToolCall"])[];
        ChatCompletionNamedToolChoice: {
            function: {
                name: string;
            };
            type: "function";
        };
        ChatCompletionNamedToolChoiceCustom: {
            custom: {
                name: string;
            };
            type: "custom";
        };
        ChatCompletionRequestAssistantMessage: {
            audio?: {
                id: string;
            } | null;
            content?: (string | components["schemas"]["ChatCompletionRequestAssistantMessageContentPart"][]) | null;
            function_call?: {
                arguments: string;
                name: string;
            } | null;
            name?: string;
            refusal?: string | null;
            role: "assistant";
            tool_calls?: components["schemas"]["ChatCompletionMessageToolCalls"];
        };
        ChatCompletionRequestAssistantMessageContentPart: components["schemas"]["ChatCompletionRequestMessageContentPartText"] | components["schemas"]["ChatCompletionRequestMessageContentPartRefusal"];
        ChatCompletionRequestDeveloperMessage: {
            content: string | components["schemas"]["ChatCompletionRequestMessageContentPartText"][];
            name?: string;
            role: "developer";
        };
        ChatCompletionRequestFunctionMessage: {
            content: string | null;
            name: string;
            role: "function";
        };
        ChatCompletionRequestMessage: components["schemas"]["ChatCompletionRequestDeveloperMessage"] | components["schemas"]["ChatCompletionRequestSystemMessage"] | components["schemas"]["ChatCompletionRequestUserMessage"] | components["schemas"]["ChatCompletionRequestAssistantMessage"] | components["schemas"]["ChatCompletionRequestToolMessage"] | components["schemas"]["ChatCompletionRequestFunctionMessage"];
        ChatCompletionRequestMessageContentPartAudio: {
            input_audio: {
                data: string;
                format: "wav" | "mp3";
            };
            prompt_cache_breakpoint?: components["schemas"]["PromptCacheBreakpointParam"];
            type: "input_audio";
        };
        ChatCompletionRequestMessageContentPartFile: {
            file: {
                file_data?: string;
                file_id?: string;
                filename?: string;
            };
            prompt_cache_breakpoint?: components["schemas"]["PromptCacheBreakpointParam"];
            type: "file";
        };
        ChatCompletionRequestMessageContentPartImage: {
            image_url: {
                detail?: "auto" | "low" | "high" | "original";
                url: string;
            };
            prompt_cache_breakpoint?: components["schemas"]["PromptCacheBreakpointParam"];
            type: "image_url";
        };
        ChatCompletionRequestMessageContentPartRefusal: {
            refusal: string;
            type: "refusal";
        };
        ChatCompletionRequestMessageContentPartText: {
            prompt_cache_breakpoint?: components["schemas"]["PromptCacheBreakpointParam"];
            text: string;
            type: "text";
        };
        ChatCompletionRequestMessageContentPartVideo: {
            type: "video_url";
            video_url: {
                url: string;
            };
        };
        ChatCompletionRequestSystemMessage: {
            content: string | components["schemas"]["ChatCompletionRequestSystemMessageContentPart"][];
            name?: string;
            role: "system";
        };
        ChatCompletionRequestSystemMessageContentPart: components["schemas"]["ChatCompletionRequestMessageContentPartText"];
        ChatCompletionRequestToolMessage: {
            content: string | components["schemas"]["ChatCompletionRequestToolMessageContentPart"][];
            role: "tool";
            tool_call_id: string;
        };
        ChatCompletionRequestToolMessageContentPart: components["schemas"]["ChatCompletionRequestMessageContentPartText"];
        ChatCompletionRequestUserMessage: {
            content: string | components["schemas"]["ChatCompletionRequestUserMessageContentPart"][];
            name?: string;
            role: "user";
        };
        ChatCompletionRequestUserMessageContentPart: components["schemas"]["ChatCompletionRequestMessageContentPartText"] | components["schemas"]["ChatCompletionRequestMessageContentPartImage"] | components["schemas"]["ChatCompletionRequestMessageContentPartAudio"] | components["schemas"]["ChatCompletionRequestMessageContentPartFile"] | components["schemas"]["ChatCompletionRequestMessageContentPartVideo"];
        ChatCompletionStreamOptions: {
            include_obfuscation?: boolean;
            include_usage?: boolean;
        } | null;
        ChatCompletionTool: {
            function: components["schemas"]["FunctionObject"];
            type: "function";
        };
        ChatCompletionToolChoiceOption: ("none" | "auto" | "required") | components["schemas"]["ChatCompletionAllowedToolsChoice"] | components["schemas"]["ChatCompletionNamedToolChoice"] | components["schemas"]["ChatCompletionNamedToolChoiceCustom"];
        ChatEvent: components["schemas"]["Output_CreateChatCompletionStreamResponse"] | components["schemas"]["GatewayErrorResponse"];
        ChatRequest: {
            audio?: never;
            frequency_penalty?: number | null;
            function_call?: ("none" | "auto") | components["schemas"]["ChatCompletionFunctionCallOption"];
            functions?: components["schemas"]["ChatCompletionFunctions"][];
            logit_bias?: {
                [key: string]: number;
            } | null;
            logprobs?: boolean | null;
            max_completion_tokens?: number | null;
            max_tokens?: number | null;
            messages: components["schemas"]["ChatCompletionRequestMessage"][];
            metadata?: components["schemas"]["Metadata"];
            modalities?: "text"[] | null;
            model: "google/gemini-3.8-flash";
            moderation?: components["schemas"]["ModerationParam"] | null;
            n?: number | null;
            parallel_tool_calls?: components["schemas"]["ParallelToolCalls"];
            prediction?: components["schemas"]["PredictionContent"] | null;
            presence_penalty?: number | null;
            prompt_cache_key?: string | null;
            prompt_cache_options?: components["schemas"]["PromptCacheOptionsParam"];
            reasoning?: {
                effort?: string;
                enabled?: boolean;
                exclude?: boolean;
                max_tokens?: number;
            };
            reasoning_effort?: components["schemas"]["ReasoningEffort"];
            response_format?: components["schemas"]["ResponseFormatText"] | components["schemas"]["ResponseFormatJsonSchema"] | components["schemas"]["ResponseFormatJsonObject"];
            safety_identifier?: string | null;
            seed?: number | null;
            service_tier?: components["schemas"]["ServiceTier"];
            stop?: components["schemas"]["StopConfiguration"];
            stream?: boolean | null;
            stream_options?: components["schemas"]["ChatCompletionStreamOptions"];
            temperature?: number | null;
            tool_choice?: components["schemas"]["ChatCompletionToolChoiceOption"];
            tools?: (components["schemas"]["ChatCompletionTool"] | components["schemas"]["CustomToolChatCompletions"])[];
            top_logprobs?: number | null;
            top_p?: number | null;
            user?: string | null;
            verbosity?: components["schemas"]["Verbosity"];
            web_search_options?: {
                search_context_size?: components["schemas"]["WebSearchContextSize"];
                user_location?: {
                    approximate: components["schemas"]["WebSearchLocation"];
                    type: "approximate";
                } | null;
            };
        };
        ChatResponse: components["schemas"]["Output_CreateChatCompletionResponse"];
        CustomToolChatCompletions: {
            custom: {
                format?: {
                    type: "text";
                } | {
                    grammar: {
                        definition: string;
                        syntax: "lark" | "regex";
                    };
                    type: "grammar";
                };
                name: string;
            };
            type: "custom";
        };
        FunctionObject: {
            name: string;
            parameters?: components["schemas"]["FunctionParameters"];
            strict?: boolean | null;
        };
        FunctionParameters: {
            [key: string]: unknown;
        };
        GatewayErrorResponse: {
            error: {
                code?: string | null;
                message: string;
                metadata?: {
                    provider_name?: unknown;
                    raw?: unknown;
                };
                param?: unknown;
                type?: string;
            };
            usage?: {
                [key: string]: unknown;
            };
        };
        Metadata: {
            [key: string]: string;
        } | null;
        ModerationConfigParam: {
            mode: components["schemas"]["ModerationMode"];
        };
        ModerationMode: "score" | "block";
        ModerationParam: {
            model: string;
            policy?: components["schemas"]["ModerationPolicyParam"] | null;
        };
        ModerationPolicyParam: {
            input?: components["schemas"]["ModerationConfigParam"] | null;
            output?: components["schemas"]["ModerationConfigParam"] | null;
        };
        Output_ChatCompletionMessageCustomToolCall: {
            custom: {
                input: string;
                name: string;
            };
            id: string;
            type: "custom";
        };
        Output_ChatCompletionMessageToolCall: {
            function: {
                arguments: string;
                name: string;
            };
            id: string;
            type: "function";
        };
        Output_ChatCompletionMessageToolCallChunk: {
            function?: {
                arguments?: string;
                name?: string;
            };
            id?: string;
            index: number;
            type?: "function";
        };
        Output_ChatCompletionMessageToolCalls: (components["schemas"]["Output_ChatCompletionMessageToolCall"] | components["schemas"]["Output_ChatCompletionMessageCustomToolCall"])[];
        Output_ChatCompletionModeration: {
            input: components["schemas"]["Output_ChatCompletionModerationResults"] | components["schemas"]["Output_ChatCompletionModerationError"];
            output: components["schemas"]["Output_ChatCompletionModerationResults"] | components["schemas"]["Output_ChatCompletionModerationError"];
        };
        Output_ChatCompletionModerationError: {
            code: string;
            message: string;
            type: "error";
        };
        Output_ChatCompletionModerationResults: {
            model: string;
            results: components["schemas"]["Output_ModerationResultBody"][];
            type: "moderation_results";
        };
        Output_ChatCompletionResponseMessage: {
            annotations?: {
                type: "url_citation";
                url_citation: {
                    end_index: number;
                    start_index: number;
                    title: string;
                    url: string;
                };
            }[];
            audio?: {
                data: string;
                expires_at: number;
                id: string;
                transcript: string;
            } | null;
            content: string | null;
            function_call?: {
                arguments: string;
                name: string;
            } | null;
            images?: {
                image_url: {
                    url: string;
                };
                type: "image_url";
            }[];
            reasoning?: string | null;
            reasoning_details?: {
                data?: string;
                format?: string;
                id?: string;
                index: number;
                signature?: string;
                text?: string;
                type: string;
            }[];
            refusal?: string | null;
            role: "assistant";
            tool_calls?: components["schemas"]["Output_ChatCompletionMessageToolCalls"] | null;
        };
        Output_ChatCompletionStreamResponseDelta: {
            content?: string | null;
            function_call?: {
                arguments?: string;
                name?: string;
            };
            images?: {
                image_url: {
                    url: string;
                };
                type: "image_url";
            }[];
            reasoning?: string | null;
            reasoning_details?: {
                data?: string;
                format?: string;
                id?: string;
                index: number;
                signature?: string;
                text?: string;
                type: string;
            }[];
            refusal?: string | null;
            role?: "developer" | "system" | "user" | "assistant" | "tool";
            tool_calls?: components["schemas"]["Output_ChatCompletionMessageToolCallChunk"][];
        };
        Output_ChatCompletionTokenLogprob: {
            bytes: number[] | null;
            logprob: number;
            token: string;
            top_logprobs: {
                bytes: number[] | null;
                logprob: number;
                token: string;
            }[];
        };
        Output_CompletionUsage: {
            completion_tokens: number;
            completion_tokens_details?: {
                accepted_prediction_tokens?: number;
                audio_tokens?: number;
                image_tokens?: number;
                reasoning_tokens?: number;
                rejected_prediction_tokens?: number;
                text_tokens?: number;
            };
            prompt_tokens: number;
            prompt_tokens_details?: {
                audio_tokens?: number;
                cache_write_tokens?: number;
                cached_tokens?: number;
                image_tokens?: number;
                text_tokens?: number;
                video_tokens?: number;
            };
            total_tokens: number;
        };
        Output_CreateChatCompletionResponse: {
            choices: {
                finish_reason: "stop" | "length" | "tool_calls" | "content_filter" | "function_call" | "no_content" | "error";
                index: number;
                logprobs?: {
                    content: components["schemas"]["Output_ChatCompletionTokenLogprob"][] | null;
                    refusal: components["schemas"]["Output_ChatCompletionTokenLogprob"][] | null;
                } | null;
                message: components["schemas"]["Output_ChatCompletionResponseMessage"];
                native_finish_reason?: string | null;
            }[];
            created: number;
            id: string;
            metadata?: components["schemas"]["Output_Metadata"];
            model: string;
            moderation?: components["schemas"]["Output_ChatCompletionModeration"] | null;
            object: "chat.completion";
            service_tier?: components["schemas"]["Output_ServiceTier"];
            system_fingerprint?: string | null;
            usage?: components["schemas"]["Output_CompletionUsage"];
        };
        Output_CreateChatCompletionStreamResponse: {
            choices: {
                delta: components["schemas"]["Output_ChatCompletionStreamResponseDelta"];
                finish_reason: "stop" | "length" | "tool_calls" | "content_filter" | "function_call" | null | "no_content" | "error";
                index: number;
                logprobs?: {
                    content: components["schemas"]["Output_ChatCompletionTokenLogprob"][] | null;
                    refusal: components["schemas"]["Output_ChatCompletionTokenLogprob"][] | null;
                } | null;
                native_finish_reason?: string | null;
            }[];
            created: number;
            id: string;
            model: string;
            moderation?: components["schemas"]["Output_ChatCompletionModeration"] | null;
            obfuscation?: string;
            object: "chat.completion.chunk";
            service_tier?: components["schemas"]["Output_ServiceTier"];
            system_fingerprint?: string | null;
            usage?: components["schemas"]["Output_CompletionUsage"] | null;
        };
        Output_Metadata: {
            [key: string]: string;
        } | null;
        Output_ModerationInputType: "text" | "image";
        Output_ModerationResultBody: {
            categories: {
                [key: string]: boolean;
            };
            category_applied_input_types: {
                [key: string]: components["schemas"]["Output_ModerationInputType"][];
            };
            category_scores: {
                [key: string]: number;
            };
            flagged: boolean;
            model: string;
            type: "moderation_result";
        };
        Output_ServiceTier: ("auto" | "default" | "flex" | "scale" | "priority" | "fast") | null;
        ParallelToolCalls: boolean;
        PredictionContent: {
            content: string | components["schemas"]["ChatCompletionRequestMessageContentPartText"][];
            type: "content";
        };
        PromptCacheBreakpointParam: {
            mode: "explicit";
        };
        PromptCacheModeEnum: "implicit" | "explicit";
        PromptCacheOptionsParam: {
            mode?: components["schemas"]["PromptCacheModeEnum"];
            ttl?: components["schemas"]["PromptCacheTTLEnum"];
        };
        PromptCacheTTLEnum: "30m";
        ReasoningEffort: ("none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max") | null;
        ResponseFormatJsonObject: {
            type: "json_object";
        };
        ResponseFormatJsonSchema: {
            json_schema: {
                name: string;
                schema?: components["schemas"]["ResponseFormatJsonSchemaSchema"];
                strict?: boolean | null;
            };
            type: "json_schema";
        };
        ResponseFormatJsonSchemaSchema: {
            [key: string]: unknown;
        };
        ResponseFormatText: {
            type: "text";
        };
        ServiceTier: ("auto" | "default" | "flex" | "scale" | "priority" | "fast") | null;
        StopConfiguration: ((string | null) | string[]) | null;
        Verbosity: ("low" | "medium" | "high") | null;
        WebSearchContextSize: "low" | "medium" | "high";
        WebSearchLocation: {
            city?: string;
            country?: string;
            region?: string;
            timezone?: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;

}
declare namespace ModelContract_77b5dbc317075e9d {
export type paths = Record<string, never>;
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        ChatCompletionAllowedTools: {
            mode: "auto" | "required";
            tools: {
                [key: string]: unknown;
            }[];
        };
        ChatCompletionAllowedToolsChoice: {
            allowed_tools: components["schemas"]["ChatCompletionAllowedTools"];
            type: "allowed_tools";
        };
        ChatCompletionFunctionCallOption: {
            name: string;
        };
        ChatCompletionFunctions: {
            name: string;
            parameters?: components["schemas"]["FunctionParameters"];
        };
        ChatCompletionMessageCustomToolCall: {
            custom: {
                input: string;
                name: string;
            };
            id: string;
            type: "custom";
        };
        ChatCompletionMessageToolCall: {
            function: {
                arguments: string;
                name: string;
            };
            id: string;
            type: "function";
        };
        ChatCompletionMessageToolCalls: (components["schemas"]["ChatCompletionMessageToolCall"] | components["schemas"]["ChatCompletionMessageCustomToolCall"])[];
        ChatCompletionNamedToolChoice: {
            function: {
                name: string;
            };
            type: "function";
        };
        ChatCompletionNamedToolChoiceCustom: {
            custom: {
                name: string;
            };
            type: "custom";
        };
        ChatCompletionRequestAssistantMessage: {
            audio?: {
                id: string;
            } | null;
            content?: (string | components["schemas"]["ChatCompletionRequestAssistantMessageContentPart"][]) | null;
            function_call?: {
                arguments: string;
                name: string;
            } | null;
            name?: string;
            refusal?: string | null;
            role: "assistant";
            tool_calls?: components["schemas"]["ChatCompletionMessageToolCalls"];
        };
        ChatCompletionRequestAssistantMessageContentPart: components["schemas"]["ChatCompletionRequestMessageContentPartText"] | components["schemas"]["ChatCompletionRequestMessageContentPartRefusal"];
        ChatCompletionRequestDeveloperMessage: {
            content: string | components["schemas"]["ChatCompletionRequestMessageContentPartText"][];
            name?: string;
            role: "developer";
        };
        ChatCompletionRequestFunctionMessage: {
            content: string | null;
            name: string;
            role: "function";
        };
        ChatCompletionRequestMessage: components["schemas"]["ChatCompletionRequestDeveloperMessage"] | components["schemas"]["ChatCompletionRequestSystemMessage"] | components["schemas"]["ChatCompletionRequestUserMessage"] | components["schemas"]["ChatCompletionRequestAssistantMessage"] | components["schemas"]["ChatCompletionRequestToolMessage"] | components["schemas"]["ChatCompletionRequestFunctionMessage"];
        ChatCompletionRequestMessageContentPartAudio: {
            input_audio: {
                data: string;
                format: "wav" | "mp3";
            };
            prompt_cache_breakpoint?: components["schemas"]["PromptCacheBreakpointParam"];
            type: "input_audio";
        };
        ChatCompletionRequestMessageContentPartFile: {
            file: {
                file_data?: string;
                file_id?: string;
                filename?: string;
            };
            prompt_cache_breakpoint?: components["schemas"]["PromptCacheBreakpointParam"];
            type: "file";
        };
        ChatCompletionRequestMessageContentPartImage: {
            image_url: {
                detail?: "auto" | "low" | "high" | "original";
                url: string;
            };
            prompt_cache_breakpoint?: components["schemas"]["PromptCacheBreakpointParam"];
            type: "image_url";
        };
        ChatCompletionRequestMessageContentPartRefusal: {
            refusal: string;
            type: "refusal";
        };
        ChatCompletionRequestMessageContentPartText: {
            prompt_cache_breakpoint?: components["schemas"]["PromptCacheBreakpointParam"];
            text: string;
            type: "text";
        };
        ChatCompletionRequestMessageContentPartVideo: {
            type: "video_url";
            video_url: {
                url: string;
            };
        };
        ChatCompletionRequestSystemMessage: {
            content: string | components["schemas"]["ChatCompletionRequestSystemMessageContentPart"][];
            name?: string;
            role: "system";
        };
        ChatCompletionRequestSystemMessageContentPart: components["schemas"]["ChatCompletionRequestMessageContentPartText"];
        ChatCompletionRequestToolMessage: {
            content: string | components["schemas"]["ChatCompletionRequestToolMessageContentPart"][];
            role: "tool";
            tool_call_id: string;
        };
        ChatCompletionRequestToolMessageContentPart: components["schemas"]["ChatCompletionRequestMessageContentPartText"];
        ChatCompletionRequestUserMessage: {
            content: string | components["schemas"]["ChatCompletionRequestUserMessageContentPart"][];
            name?: string;
            role: "user";
        };
        ChatCompletionRequestUserMessageContentPart: components["schemas"]["ChatCompletionRequestMessageContentPartText"] | components["schemas"]["ChatCompletionRequestMessageContentPartImage"] | components["schemas"]["ChatCompletionRequestMessageContentPartAudio"] | components["schemas"]["ChatCompletionRequestMessageContentPartFile"] | components["schemas"]["ChatCompletionRequestMessageContentPartVideo"];
        ChatCompletionStreamOptions: {
            include_obfuscation?: boolean;
            include_usage?: boolean;
        } | null;
        ChatCompletionTool: {
            function: components["schemas"]["FunctionObject"];
            type: "function";
        };
        ChatCompletionToolChoiceOption: ("none" | "auto" | "required") | components["schemas"]["ChatCompletionAllowedToolsChoice"] | components["schemas"]["ChatCompletionNamedToolChoice"] | components["schemas"]["ChatCompletionNamedToolChoiceCustom"];
        ChatEvent: components["schemas"]["Output_CreateChatCompletionStreamResponse"] | components["schemas"]["GatewayErrorResponse"];
        ChatRequest: {
            audio?: never;
            frequency_penalty?: number | null;
            function_call?: ("none" | "auto") | components["schemas"]["ChatCompletionFunctionCallOption"];
            functions?: components["schemas"]["ChatCompletionFunctions"][];
            logit_bias?: {
                [key: string]: number;
            } | null;
            logprobs?: boolean | null;
            max_completion_tokens?: number | null;
            max_tokens?: number | null;
            messages: components["schemas"]["ChatCompletionRequestMessage"][];
            metadata?: components["schemas"]["Metadata"];
            modalities?: "text"[] | null;
            model: "google/gemini-3.8-flash";
            moderation?: components["schemas"]["ModerationParam"] | null;
            n?: number | null;
            parallel_tool_calls?: components["schemas"]["ParallelToolCalls"];
            prediction?: components["schemas"]["PredictionContent"] | null;
            presence_penalty?: number | null;
            prompt_cache_key?: string | null;
            prompt_cache_options?: components["schemas"]["PromptCacheOptionsParam"];
            reasoning?: {
                effort?: string;
                enabled?: boolean;
                exclude?: boolean;
                max_tokens?: number;
            };
            reasoning_effort?: components["schemas"]["ReasoningEffort"];
            response_format?: components["schemas"]["ResponseFormatText"] | components["schemas"]["ResponseFormatJsonSchema"] | components["schemas"]["ResponseFormatJsonObject"];
            safety_identifier?: string | null;
            seed?: number | null;
            service_tier?: components["schemas"]["ServiceTier"];
            stop?: components["schemas"]["StopConfiguration"];
            stream?: boolean | null;
            stream_options?: components["schemas"]["ChatCompletionStreamOptions"];
            temperature?: number | null;
            tool_choice?: components["schemas"]["ChatCompletionToolChoiceOption"];
            tools?: (components["schemas"]["ChatCompletionTool"] | components["schemas"]["CustomToolChatCompletions"])[];
            top_logprobs?: number | null;
            top_p?: number | null;
            user?: string | null;
            verbosity?: components["schemas"]["Verbosity"];
            web_search_options?: {
                search_context_size?: components["schemas"]["WebSearchContextSize"];
                user_location?: {
                    approximate: components["schemas"]["WebSearchLocation"];
                    type: "approximate";
                } | null;
            };
        };
        ChatResponse: components["schemas"]["Output_CreateChatCompletionResponse"];
        CustomToolChatCompletions: {
            custom: {
                format?: {
                    type: "text";
                } | {
                    grammar: {
                        definition: string;
                        syntax: "lark" | "regex";
                    };
                    type: "grammar";
                };
                name: string;
            };
            type: "custom";
        };
        FunctionObject: {
            name: string;
            parameters?: components["schemas"]["FunctionParameters"];
            strict?: boolean | null;
        };
        FunctionParameters: {
            [key: string]: unknown;
        };
        GatewayErrorResponse: {
            error: {
                code?: string | null;
                message: string;
                metadata?: {
                    provider_name?: unknown;
                    raw?: unknown;
                };
                param?: unknown;
                type?: string;
            };
            usage?: {
                [key: string]: unknown;
            };
        };
        Metadata: {
            [key: string]: string;
        } | null;
        ModerationConfigParam: {
            mode: components["schemas"]["ModerationMode"];
        };
        ModerationMode: "score" | "block";
        ModerationParam: {
            model: string;
            policy?: components["schemas"]["ModerationPolicyParam"] | null;
        };
        ModerationPolicyParam: {
            input?: components["schemas"]["ModerationConfigParam"] | null;
            output?: components["schemas"]["ModerationConfigParam"] | null;
        };
        Output_ChatCompletionMessageCustomToolCall: {
            custom: {
                input: string;
                name: string;
            };
            id: string;
            type: "custom";
        };
        Output_ChatCompletionMessageToolCall: {
            function: {
                arguments: string;
                name: string;
            };
            id: string;
            type: "function";
        };
        Output_ChatCompletionMessageToolCallChunk: {
            function?: {
                arguments?: string;
                name?: string;
            };
            id?: string;
            index: number;
            type?: "function";
        };
        Output_ChatCompletionMessageToolCalls: (components["schemas"]["Output_ChatCompletionMessageToolCall"] | components["schemas"]["Output_ChatCompletionMessageCustomToolCall"])[];
        Output_ChatCompletionModeration: {
            input: components["schemas"]["Output_ChatCompletionModerationResults"] | components["schemas"]["Output_ChatCompletionModerationError"];
            output: components["schemas"]["Output_ChatCompletionModerationResults"] | components["schemas"]["Output_ChatCompletionModerationError"];
        };
        Output_ChatCompletionModerationError: {
            code: string;
            message: string;
            type: "error";
        };
        Output_ChatCompletionModerationResults: {
            model: string;
            results: components["schemas"]["Output_ModerationResultBody"][];
            type: "moderation_results";
        };
        Output_ChatCompletionResponseMessage: {
            annotations?: {
                type: "url_citation";
                url_citation: {
                    end_index: number;
                    start_index: number;
                    title: string;
                    url: string;
                };
            }[];
            audio?: {
                data: string;
                expires_at: number;
                id: string;
                transcript: string;
            } | null;
            content: string | null;
            function_call?: {
                arguments: string;
                name: string;
            } | null;
            images?: {
                image_url: {
                    url: string;
                };
                type: "image_url";
            }[];
            reasoning?: string | null;
            reasoning_details?: {
                data?: string;
                format?: string;
                id?: string;
                index: number;
                signature?: string;
                text?: string;
                type: string;
            }[];
            refusal?: string | null;
            role: "assistant";
            tool_calls?: components["schemas"]["Output_ChatCompletionMessageToolCalls"] | null;
        };
        Output_ChatCompletionStreamResponseDelta: {
            content?: string | null;
            function_call?: {
                arguments?: string;
                name?: string;
            };
            images?: {
                image_url: {
                    url: string;
                };
                type: "image_url";
            }[];
            reasoning?: string | null;
            reasoning_details?: {
                data?: string;
                format?: string;
                id?: string;
                index: number;
                signature?: string;
                text?: string;
                type: string;
            }[];
            refusal?: string | null;
            role?: "developer" | "system" | "user" | "assistant" | "tool";
            tool_calls?: components["schemas"]["Output_ChatCompletionMessageToolCallChunk"][];
        };
        Output_ChatCompletionTokenLogprob: {
            bytes: number[] | null;
            logprob: number;
            token: string;
            top_logprobs: {
                bytes: number[] | null;
                logprob: number;
                token: string;
            }[];
        };
        Output_CompletionUsage: {
            completion_tokens: number;
            completion_tokens_details?: {
                accepted_prediction_tokens?: number;
                audio_tokens?: number;
                image_tokens?: number;
                reasoning_tokens?: number;
                rejected_prediction_tokens?: number;
                text_tokens?: number;
            };
            prompt_tokens: number;
            prompt_tokens_details?: {
                audio_tokens?: number;
                cache_write_tokens?: number;
                cached_tokens?: number;
                image_tokens?: number;
                text_tokens?: number;
                video_tokens?: number;
            };
            total_tokens: number;
        };
        Output_CreateChatCompletionResponse: {
            choices: {
                finish_reason: "stop" | "length" | "tool_calls" | "content_filter" | "function_call" | "no_content" | "error";
                index: number;
                logprobs?: {
                    content: components["schemas"]["Output_ChatCompletionTokenLogprob"][] | null;
                    refusal: components["schemas"]["Output_ChatCompletionTokenLogprob"][] | null;
                } | null;
                message: components["schemas"]["Output_ChatCompletionResponseMessage"];
                native_finish_reason?: string | null;
            }[];
            created: number;
            id: string;
            metadata?: components["schemas"]["Output_Metadata"];
            model: string;
            moderation?: components["schemas"]["Output_ChatCompletionModeration"] | null;
            object: "chat.completion";
            service_tier?: components["schemas"]["Output_ServiceTier"];
            system_fingerprint?: string | null;
            usage?: components["schemas"]["Output_CompletionUsage"];
        };
        Output_CreateChatCompletionStreamResponse: {
            choices: {
                delta: components["schemas"]["Output_ChatCompletionStreamResponseDelta"];
                finish_reason: "stop" | "length" | "tool_calls" | "content_filter" | "function_call" | null | "no_content" | "error";
                index: number;
                logprobs?: {
                    content: components["schemas"]["Output_ChatCompletionTokenLogprob"][] | null;
                    refusal: components["schemas"]["Output_ChatCompletionTokenLogprob"][] | null;
                } | null;
                native_finish_reason?: string | null;
            }[];
            created: number;
            id: string;
            model: string;
            moderation?: components["schemas"]["Output_ChatCompletionModeration"] | null;
            obfuscation?: string;
            object: "chat.completion.chunk";
            service_tier?: components["schemas"]["Output_ServiceTier"];
            system_fingerprint?: string | null;
            usage?: components["schemas"]["Output_CompletionUsage"] | null;
        };
        Output_Metadata: {
            [key: string]: string;
        } | null;
        Output_ModerationInputType: "text" | "image";
        Output_ModerationResultBody: {
            categories: {
                [key: string]: boolean;
            };
            category_applied_input_types: {
                [key: string]: components["schemas"]["Output_ModerationInputType"][];
            };
            category_scores: {
                [key: string]: number;
            };
            flagged: boolean;
            model: string;
            type: "moderation_result";
        };
        Output_ServiceTier: ("auto" | "default" | "flex" | "scale" | "priority" | "fast") | null;
        ParallelToolCalls: boolean;
        PredictionContent: {
            content: string | components["schemas"]["ChatCompletionRequestMessageContentPartText"][];
            type: "content";
        };
        PromptCacheBreakpointParam: {
            mode: "explicit";
        };
        PromptCacheModeEnum: "implicit" | "explicit";
        PromptCacheOptionsParam: {
            mode?: components["schemas"]["PromptCacheModeEnum"];
            ttl?: components["schemas"]["PromptCacheTTLEnum"];
        };
        PromptCacheTTLEnum: "30m";
        ReasoningEffort: ("none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max") | null;
        ResponseFormatJsonObject: {
            type: "json_object";
        };
        ResponseFormatJsonSchema: {
            json_schema: {
                name: string;
                schema?: components["schemas"]["ResponseFormatJsonSchemaSchema"];
                strict?: boolean | null;
            };
            type: "json_schema";
        };
        ResponseFormatJsonSchemaSchema: {
            [key: string]: unknown;
        };
        ResponseFormatText: {
            type: "text";
        };
        ServiceTier: ("auto" | "default" | "flex" | "scale" | "priority" | "fast") | null;
        StopConfiguration: ((string | null) | string[]) | null;
        Verbosity: ("low" | "medium" | "high") | null;
        WebSearchContextSize: "low" | "medium" | "high";
        WebSearchLocation: {
            city?: string;
            country?: string;
            region?: string;
            timezone?: string;
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;

}
/* The MIT License

Copyright (c) OpenAI (https://openai.com)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
 */
declare namespace ModelContract_0ba35fa84594102e {
export type paths = Record<string, never>;
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        GatewayErrorResponse: {
            error: {
                code?: string | null;
                message: string;
                metadata?: {
                    provider_name?: unknown;
                    raw?: unknown;
                };
                param?: unknown;
                type?: string;
            };
            usage?: {
                [key: string]: unknown;
            };
        };
        GatewayImageError: {
            error: {
                code?: string | null;
                message: string;
                metadata?: {
                    provider_name?: unknown;
                    raw?: unknown;
                };
                param?: unknown;
                type?: string;
            };
            type: "error";
        };
        ImageEditEvent: components["schemas"]["Output_ImageEditStreamEvent"] | components["schemas"]["GatewayErrorResponse"] | components["schemas"]["GatewayImageError"];
        ImageEditRequest: {
            background?: ("transparent" | "opaque" | "auto") | null;
            image: Blob | Blob[];
            mask?: Blob;
            model: "openai/gpt-image-2.5-flare";
            n?: number | null;
            output_compression?: number | null;
            output_format?: ("png" | "jpeg" | "webp") | null;
            partial_images?: components["schemas"]["PartialImages"];
            prompt: string;
            quality?: ("low" | "medium" | "high" | "xhigh" | "max" | "auto") | null;
            size?: (string | ("1024x1024" | "1536x1024" | "1024x1536" | "auto" | "256x256" | "512x512")) | null;
            stream?: boolean | null;
            user?: string;
        };
        ImageEditResponse: components["schemas"]["Output_ImagesResponse"];
        ImageGenerationEvent: components["schemas"]["Output_ImageGenStreamEvent"] | components["schemas"]["GatewayErrorResponse"] | components["schemas"]["GatewayImageError"];
        ImageGenerationRequest: {
            background?: ("transparent" | "opaque" | "auto") | null;
            model: "openai/gpt-image-2.5-flare";
            moderation?: ("low" | "auto") | null;
            n?: number | null;
            output_compression?: number | null;
            output_format?: ("png" | "jpeg" | "webp") | null;
            partial_images?: components["schemas"]["PartialImages"];
            prompt: string;
            quality?: ("low" | "medium" | "high" | "xhigh" | "max" | "auto") | null;
            size?: (string | ("auto" | "1024x1024" | "1536x1024" | "1024x1536" | "256x256" | "512x512" | "1792x1024" | "1024x1792")) | null;
            stream?: boolean | null;
            user?: string;
        };
        ImageGenerationResponse: components["schemas"]["Output_ImagesResponse"];
        Output_Image: {
            b64_json?: string;
            revised_prompt?: string;
            url?: string;
        };
        Output_ImageEditCompletedEvent: {
            b64_json: string;
            background: "transparent" | "opaque" | "auto";
            created_at: number;
            output_format: "png" | "webp" | "jpeg";
            quality: "low" | "medium" | "high" | "xhigh" | "max" | "auto";
            size: string | ("1024x1024" | "1024x1536" | "1536x1024" | "auto");
            type: "image_edit.completed";
            usage: components["schemas"]["Output_ImagesUsage"];
        };
        Output_ImageEditPartialImageEvent: {
            b64_json: string;
            background: "transparent" | "opaque" | "auto";
            created_at: number;
            output_format: "png" | "webp" | "jpeg";
            partial_image_index: number;
            quality: "low" | "medium" | "high" | "xhigh" | "max" | "auto";
            size: string | ("1024x1024" | "1024x1536" | "1536x1024" | "auto");
            type: "image_edit.partial_image";
        };
        Output_ImageEditStreamEvent: components["schemas"]["Output_ImageEditPartialImageEvent"] | components["schemas"]["Output_ImageEditCompletedEvent"];
        Output_ImageGenCompletedEvent: {
            b64_json: string;
            background: "transparent" | "opaque" | "auto";
            created_at: number;
            output_format: "png" | "webp" | "jpeg";
            quality: "low" | "medium" | "high" | "xhigh" | "max" | "auto";
            size: string | ("1024x1024" | "1024x1536" | "1536x1024" | "auto");
            type: "image_generation.completed";
            usage: components["schemas"]["Output_ImagesUsage"];
        };
        Output_ImageGenInputUsageDetails: {
            image_tokens: number;
            text_tokens: number;
        };
        Output_ImageGenOutputTokensDetails: {
            image_tokens: number;
            text_tokens: number;
        };
        Output_ImageGenPartialImageEvent: {
            b64_json: string;
            background: "transparent" | "opaque" | "auto";
            created_at: number;
            output_format: "png" | "webp" | "jpeg";
            partial_image_index: number;
            quality: "low" | "medium" | "high" | "xhigh" | "max" | "auto";
            size: string | ("1024x1024" | "1024x1536" | "1536x1024" | "auto");
            type: "image_generation.partial_image";
        };
        Output_ImageGenStreamEvent: components["schemas"]["Output_ImageGenPartialImageEvent"] | components["schemas"]["Output_ImageGenCompletedEvent"];
        Output_ImageGenUsage: {
            input_tokens: number;
            input_tokens_details: components["schemas"]["Output_ImageGenInputUsageDetails"];
            output_tokens: number;
            output_tokens_details?: components["schemas"]["Output_ImageGenOutputTokensDetails"];
            total_tokens: number;
        };
        Output_ImagesResponse: {
            background?: "transparent" | "opaque";
            created: number;
            data?: components["schemas"]["Output_Image"][];
            output_format?: "png" | "webp" | "jpeg";
            quality?: "low" | "medium" | "high" | "xhigh" | "max";
            size?: string | ("1024x1024" | "1024x1536" | "1536x1024");
            usage?: components["schemas"]["Output_ImageGenUsage"];
        };
        Output_ImagesUsage: {
            input_tokens: number;
            input_tokens_details: {
                image_tokens: number;
                text_tokens: number;
            };
            output_tokens: number;
            total_tokens: number;
        };
        PartialImages: number | null;
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;

}
/* The MIT License

Copyright (c) OpenAI (https://openai.com)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
 */
declare namespace ModelContract_2cd0b36f7d297877 {
export type paths = Record<string, never>;
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        GatewayErrorResponse: {
            error: {
                code?: string | null;
                message: string;
                metadata?: {
                    provider_name?: unknown;
                    raw?: unknown;
                };
                param?: unknown;
                type?: string;
            };
            usage?: {
                [key: string]: unknown;
            };
        };
        Output_CreateTranscriptionResponseJson: {
            languages?: components["schemas"]["Output_TranscriptionLanguage"][];
            logprobs?: {
                bytes?: number[];
                logprob?: number;
                token?: string;
            }[];
            text: string;
            usage?: components["schemas"]["Output_TranscriptTextUsageTokens"] | components["schemas"]["Output_TranscriptTextUsageDuration"];
        };
        Output_CreateTranscriptionResponseStreamEvent: components["schemas"]["Output_TranscriptTextSegmentEvent"] | components["schemas"]["Output_TranscriptTextDeltaEvent"] | components["schemas"]["Output_TranscriptTextDoneEvent"];
        Output_TranscriptionLanguage: {
            code: string;
        };
        Output_TranscriptTextDeltaEvent: {
            delta: string;
            logprobs?: {
                bytes?: number[];
                logprob?: number;
                token?: string;
            }[];
            segment_id?: string;
            type: "transcript.text.delta";
        };
        Output_TranscriptTextDoneEvent: {
            languages?: components["schemas"]["Output_TranscriptionLanguage"][];
            logprobs?: {
                bytes?: number[];
                logprob?: number;
                token?: string;
            }[];
            text: string;
            type: "transcript.text.done";
            usage?: components["schemas"]["Output_TranscriptTextUsageTokens"];
        };
        Output_TranscriptTextSegmentEvent: {
            end: number;
            id: string;
            speaker: string;
            start: number;
            text: string;
            type: "transcript.text.segment";
        };
        Output_TranscriptTextUsageDuration: {
            seconds: number;
            type: "duration";
        };
        Output_TranscriptTextUsageTokens: {
            input_token_details?: {
                audio_tokens?: number;
                text_tokens?: number;
            };
            input_tokens: number;
            output_tokens: number;
            total_tokens: number;
            type: "tokens";
        };
        TranscriptionEvent: components["schemas"]["Output_CreateTranscriptionResponseStreamEvent"] | components["schemas"]["GatewayErrorResponse"];
        TranscriptionInclude: "logprobs";
        TranscriptionRequest: {
            chunking_strategy?: ("auto" | components["schemas"]["VadConfig"]) | null;
            file: Blob;
            include?: components["schemas"]["TranscriptionInclude"][];
            keywords?: string[];
            known_speaker_names?: string[];
            known_speaker_references?: string[];
            language?: string;
            languages?: string[];
            model: "openai/gpt-transcribe";
            prompt?: string;
            response_format?: "json" | "text";
            stream?: boolean | null;
            temperature?: number;
        };
        TranscriptionResponse: components["schemas"]["Output_CreateTranscriptionResponseJson"] | string;
        VadConfig: {
            prefix_padding_ms?: number;
            silence_duration_ms?: number;
            threshold?: number;
            type: "server_vad";
        };
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export type operations = Record<string, never>;

}
declare module "@lovable.dev/ai-gateway" {
  interface GeneratedModelsBySurface {
    "chat-completions": "google/gemini-2.5-flash" | "google/gemini-2.5-flash-image" | "google/gemini-2.5-flash-lite" | "google/gemini-2.5-pro" | "google/gemini-3-flash-preview" | "google/gemini-3-pro-image" | "google/gemini-3.1-flash-image" | "google/gemini-3.1-flash-lite" | "google/gemini-3.1-pro-preview" | "google/gemini-3.5-flash" | "google/gemini-3.6-flash" | "google/gemini-3.7-flash" | "google/gemini-3.8-flash" | "openai/chat-latest" | "openai/gpt-5" | "openai/gpt-5-mini" | "openai/gpt-5-nano" | "openai/gpt-5.2" | "openai/gpt-5.4" | "openai/gpt-5.4-mini" | "openai/gpt-5.4-nano" | "openai/gpt-5.5" | "openai/gpt-5.6-luna" | "openai/gpt-5.6-sol" | "openai/gpt-5.6-terra" | "openai/gpt-6-astra";
    "responses": "openai/chat-latest" | "openai/gpt-5" | "openai/gpt-5-mini" | "openai/gpt-5-nano" | "openai/gpt-5.2" | "openai/gpt-5.4" | "openai/gpt-5.4-mini" | "openai/gpt-5.4-nano" | "openai/gpt-5.4-pro" | "openai/gpt-5.5" | "openai/gpt-5.5-pro" | "openai/gpt-5.6-luna" | "openai/gpt-5.6-sol" | "openai/gpt-5.6-terra" | "openai/gpt-6-astra";
    "messages": never;
    "interactions": never;
    "image-generation": "google/gemini-2.5-flash-image" | "google/gemini-3-pro-image" | "google/gemini-3.1-flash-image" | "google/gemini-3.1-flash-lite-image" | "google/gemini-nano-banana-3" | "openai/gpt-image-1-mini" | "openai/gpt-image-2";
    "image-edit": "openai/gpt-image-1-mini" | "openai/gpt-image-2";
    "embeddings": "google/gemini-embedding-001" | "google/gemini-embedding-2" | "openai/text-embedding-3-large" | "openai/text-embedding-3-small";
    "speech": "google/gemini-2.5-flash-lite-preview-tts" | "google/gemini-2.5-flash-tts" | "google/gemini-2.5-pro-tts" | "google/gemini-3.1-flash-tts-preview" | "openai/gpt-4o-mini-tts";
    "transcription": "google/gemini-3.5-transcribe" | "openai/gpt-4o-mini-transcribe" | "openai/gpt-4o-transcribe" | "openai/gpt-transcribe";
    "music": never;
    "videos": "google/gemini-omni-1.1-flash" | "google/veo-3.1" | "google/veo-3.1-fast" | "google/veo-3.1-lite";
    "systemone": never;
    "live": never;
  }
  interface ModelDeprecations {
    "google/gemini-2.5-flash-image": { replacedBy: "google/gemini-3-pro-image" };
    "google/gemini-2.5-flash-lite-preview-tts": { replacedBy: "google/gemini-2.5-flash-tts" };
    "google/gemini-3.1-flash-image": Record<string, never>;
    "google/gemini-3.5-flash": { replacedBy: "google/gemini-3.8-flash" };
    "google/gemini-3.7-flash": { replacedBy: "google/gemini-3.8-flash" };
    "openai/gpt-4o-mini-transcribe": Record<string, never>;
    "openai/gpt-4o-mini-tts": Record<string, never>;
    "openai/gpt-4o-transcribe": Record<string, never>;
    "openai/gpt-5.2": { replacedBy: "openai/gpt-5.6-sol" };
    "openai/gpt-5.4-nano": { replacedBy: "openai/gpt-6-luna" };
    "openai/gpt-5.4-pro": { replacedBy: "openai/gpt-5.5-pro" };
  }
  interface ModelRetirements {
    "anthropic/claude-haiku-4-5": { replacedBy: "anthropic/claude-haiku-5-5" };
    "anthropic/claude-haiku-4-5-20251001": { replacedBy: "anthropic/claude-haiku-5-5" };
    "google/gemini-2.5-flash": { replacedBy: "google/gemini-3.8-flash" };
    "google/gemini-2.5-flash-image-preview": { replacedBy: "google/gemini-2.5-flash-image" };
    "google/gemini-2.5-flash-lite": { replacedBy: "google/gemini-3.1-flash-lite" };
    "google/gemini-2.5-pro": { replacedBy: "google/gemini-3.8-flash" };
    "google/gemini-3-pro-image-preview": { replacedBy: "google/gemini-3-pro-image" };
    "google/gemini-3-pro-preview": { replacedBy: "google/gemini-3.1-pro-preview" };
    "google/gemini-3.1-flash-image-preview": { replacedBy: "google/gemini-3.1-flash-image" };
    "google/gemini-3.1-flash-lite-preview": { replacedBy: "google/gemini-3.1-flash-lite" };
    "google/gemini-3.6-flash": { replacedBy: "google/gemini-3.8-flash" };
    "google/gemini-embedding-2-preview": { replacedBy: "google/gemini-embedding-2" };
    "openai/gpt-5": { replacedBy: "openai/gpt-6-sol" };
    "openai/gpt-5-mini": { replacedBy: "openai/gpt-6-luna" };
    "openai/gpt-5-nano": { replacedBy: "openai/gpt-6-luna" };
    "openai/gpt-image-1-mini": { replacedBy: "openai/gpt-image-2.5-flare" };
  }
  interface ChatFieldsByModel {
    /** @deprecated Retired. The gateway answers with google/gemini-3.8-flash; name that model. */
    "google/gemini-2.5-flash": ModelContract_cd62f9d5ea30935d.components["schemas"]["ChatRequest"];
  }
  interface ChatResponseByModel {
    /** @deprecated Retired. The gateway answers with google/gemini-3.8-flash; name that model. */
    "google/gemini-2.5-flash": ModelContract_cd62f9d5ea30935d.components["schemas"]["ChatResponse"];
  }
  interface ChatEventByModel {
    /** @deprecated Retired. The gateway answers with google/gemini-3.8-flash; name that model. */
    "google/gemini-2.5-flash": ModelContract_cd62f9d5ea30935d.components["schemas"]["ChatEvent"];
  }
  interface ChatFieldsByModel {
    /** @deprecated Retired. The gateway answers with google/gemini-3.1-flash-lite; name that model. */
    "google/gemini-2.5-flash-lite": ModelContract_aa393677798a6e79.components["schemas"]["ChatRequest"];
  }
  interface ChatResponseByModel {
    /** @deprecated Retired. The gateway answers with google/gemini-3.1-flash-lite; name that model. */
    "google/gemini-2.5-flash-lite": ModelContract_aa393677798a6e79.components["schemas"]["ChatResponse"];
  }
  interface ChatEventByModel {
    /** @deprecated Retired. The gateway answers with google/gemini-3.1-flash-lite; name that model. */
    "google/gemini-2.5-flash-lite": ModelContract_aa393677798a6e79.components["schemas"]["ChatEvent"];
  }
  interface ChatFieldsByModel {
    /** @deprecated Retired. The gateway answers with google/gemini-3.8-flash; name that model. */
    "google/gemini-2.5-pro": ModelContract_962e7b87ec69a9e3.components["schemas"]["ChatRequest"];
  }
  interface ChatResponseByModel {
    /** @deprecated Retired. The gateway answers with google/gemini-3.8-flash; name that model. */
    "google/gemini-2.5-pro": ModelContract_962e7b87ec69a9e3.components["schemas"]["ChatResponse"];
  }
  interface ChatEventByModel {
    /** @deprecated Retired. The gateway answers with google/gemini-3.8-flash; name that model. */
    "google/gemini-2.5-pro": ModelContract_962e7b87ec69a9e3.components["schemas"]["ChatEvent"];
  }
  interface ChatFieldsByModel {
    /** @deprecated Retired. The gateway answers with google/gemini-3.8-flash; name that model. */
    "google/gemini-3.6-flash": ModelContract_77b5dbc317075e9d.components["schemas"]["ChatRequest"];
  }
  interface ChatResponseByModel {
    /** @deprecated Retired. The gateway answers with google/gemini-3.8-flash; name that model. */
    "google/gemini-3.6-flash": ModelContract_77b5dbc317075e9d.components["schemas"]["ChatResponse"];
  }
  interface ChatEventByModel {
    /** @deprecated Retired. The gateway answers with google/gemini-3.8-flash; name that model. */
    "google/gemini-3.6-flash": ModelContract_77b5dbc317075e9d.components["schemas"]["ChatEvent"];
  }
  interface ImageFieldsByModel {
    /** @deprecated Retired. The gateway answers with openai/gpt-image-2.5-flare; name that model. */
    "openai/gpt-image-1-mini": ModelContract_0ba35fa84594102e.components["schemas"]["ImageGenerationRequest"];
  }
  interface ImageEditFieldsByModel {
    /** @deprecated Retired. The gateway answers with openai/gpt-image-2.5-flare; name that model. */
    "openai/gpt-image-1-mini": ModelContract_0ba35fa84594102e.components["schemas"]["ImageEditRequest"];
  }
  interface ImageResponseByModel {
    /** @deprecated Retired. The gateway answers with openai/gpt-image-2.5-flare; name that model. */
    "openai/gpt-image-1-mini": ModelContract_0ba35fa84594102e.components["schemas"]["ImageGenerationResponse"];
  }
  interface ImageEditResponseByModel {
    /** @deprecated Retired. The gateway answers with openai/gpt-image-2.5-flare; name that model. */
    "openai/gpt-image-1-mini": ModelContract_0ba35fa84594102e.components["schemas"]["ImageEditResponse"];
  }
  interface ImageEventByModel {
    /** @deprecated Retired. The gateway answers with openai/gpt-image-2.5-flare; name that model. */
    "openai/gpt-image-1-mini": ModelContract_0ba35fa84594102e.components["schemas"]["ImageGenerationEvent"];
  }
  interface ImageEditEventByModel {
    /** @deprecated Retired. The gateway answers with openai/gpt-image-2.5-flare; name that model. */
    "openai/gpt-image-1-mini": ModelContract_0ba35fa84594102e.components["schemas"]["ImageEditEvent"];
  }
  interface TranscriptionFieldsByModel {
    "openai/gpt-transcribe": ModelContract_2cd0b36f7d297877.components["schemas"]["TranscriptionRequest"];
  }
  interface TranscriptionResponseByModel {
    "openai/gpt-transcribe": ModelContract_2cd0b36f7d297877.components["schemas"]["TranscriptionResponse"];
  }
  interface TranscriptionEventByModel {
    "openai/gpt-transcribe": ModelContract_2cd0b36f7d297877.components["schemas"]["TranscriptionEvent"];
  }
}
