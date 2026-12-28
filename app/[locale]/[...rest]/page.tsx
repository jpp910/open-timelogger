import { notFound } from "next/navigation";

/** Any other address: the "not found" page, in the right language. */
export default function UnknownPage() {
  notFound();
}
