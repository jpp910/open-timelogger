import { getRequestConfig } from "next-intl/server";
import { MESSAGES } from "./messages";
import { toLocale } from "./routing";

export default getRequestConfig(async ({ requestLocale }) => {
  const locale = toLocale(await requestLocale);
  return { locale, messages: MESSAGES[locale], timeZone: "Europe/Lisbon" };
});
