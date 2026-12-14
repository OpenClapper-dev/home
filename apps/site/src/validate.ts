/** A 400 that names the field it is about: the page shows the message under that field. */
import { SubmissionError } from "@openclapper/home-vocab";
import { HttpError } from "./http.ts";

export class FieldError extends HttpError {
  field: string;
  constructor(field: string, message: string) {
    super(400, message);
    this.field = field;
  }
}

/** Runs a parser from packages/vocab; its SubmissionError becomes the 400. */
export function checked<T>(parse: () => T): T {
  try {
    return parse();
  } catch (err) {
    if (err instanceof SubmissionError) throw new FieldError(err.field, err.message);
    throw err;
  }
}
