import LOGO from "../../brand/logo-dark.svg";
import { h } from "./ui.ts";
export const logo = () => h("img", { class: "logo", src: LOGO, alt: "GradePath", width: 164 });
export const makers = () => h("p", { class: "makers" }, "Developed by Dev Boyz");
