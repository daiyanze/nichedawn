/** Reading what the pages for sponsors need. While sponsors are closed the site answers "not found", and the page is then not there. */
import type { MySponsorships, SponsorForm } from "../../src/me";
import { HttpError, notFound } from "../../lean";
import { data, load } from "./site";

const there = async <T>(at: string): Promise<T> => {
  // what is free and how it stands can have changed a moment ago
  data.clear(at);
  return load<T>(at).catch((e) => { if (e instanceof HttpError && e.status === 404) return notFound(); throw e; });
};
export const readForm = () => there<SponsorForm>("/api/sponsor/form");
export const readMine = () => there<MySponsorships>("/api/sponsor/mine");
