import en from "@/messages/en.json";
import pt from "@/messages/pt.json";
import type { AppLocale } from "./routing";

/**
 * The messages of both languages, to translate with an explicit language where there is no route
 * language (server actions, route handlers, emails): getTranslations does not work there.
 */
export const MESSAGES: Record<AppLocale, typeof pt> = { pt, en };
