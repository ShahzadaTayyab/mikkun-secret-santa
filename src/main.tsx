import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createHashRouter, RouterProvider } from "react-router";
import "./index.css";
import { Home } from "./screens/Home";
import { Faq } from "./screens/Faq";
import { MikkunLab } from "./dev/MikkunLab";

// Hash routing (#/faq) so GitHub Pages never 404s on refresh.
const router = createHashRouter([
  { path: "/", element: <Home /> },
  { path: "/faq", element: <Faq /> },
  { path: "/dev/mikkun", element: <MikkunLab /> },
  { path: "*", element: <Home /> },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
