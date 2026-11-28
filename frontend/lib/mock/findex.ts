import type { CountryContext } from "../types";
import data from "../data/findex.json";

// Real World Bank Global Findex values, fetched by ml/src/fetch_findex.py from the
// World Bank data API (source 28). The same file the API serves (backend/data/findex.json),
// so the web app shows real figures even when it runs without the API.
export const COUNTRIES: CountryContext[] = (data as CountryContext[]).map((c) => ({ ...c, data_status: "findex" }));

export const getCountry = (iso3: string) => COUNTRIES.find((c) => c.iso3 === iso3) ?? COUNTRIES[0];
