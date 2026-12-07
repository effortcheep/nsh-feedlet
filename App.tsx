import { mount } from "nsh";
// System fonts only: SF/PingFang on iOS, Roboto/Noto on Android; the serif
// family is the system's `serif`. No font is shipped with the app.
import { initStore } from "./src/store/db";
import { Main } from "./src/screens/Main";

initStore();
mount(Main);
