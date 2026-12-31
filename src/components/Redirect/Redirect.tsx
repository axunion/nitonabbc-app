import { useNavigate } from "@solidjs/router";
import { onSettled } from "solid-js";

/** Replaces the current history entry with `href` as soon as it renders. */
export function Redirect(props: { href: string }) {
  const navigate = useNavigate();
  onSettled(() => {
    navigate(props.href, { replace: true });
  });
  return null;
}
