"use client";

import { createContext, useContext } from "react";

/** ¿Está configurada la IA (ANTHROPIC_API_KEY) en el servidor? Sin ella se ocultan las funciones de Claude. */
const AiContext = createContext(false);

export const AiProvider = AiContext.Provider;
export const useAi = () => useContext(AiContext);
