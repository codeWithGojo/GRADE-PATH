/* A phone-sized browser for checking the app. The first time on a computer: npx playwright install chromium */
import { chromium } from "playwright";
export const openBrowser = () => chromium.launch();
