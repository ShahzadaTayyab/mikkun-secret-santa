import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createHashRouter, Navigate, RouterProvider } from "react-router";
import "./index.css";
import { ErrorBoundary, RouteError } from "./app/ErrorScreen";
import { Gate, Root } from "./app/Gate";
import { installGlobalErrorReporting } from "./lib/report";
import { MikkunLab } from "./dev/MikkunLab";
import { Admin } from "./screens/Admin";
import { BoxSoon, DealSoon, WaitingSoon } from "./screens/ComingSoon";
import { Faq } from "./screens/Faq";
import { Home } from "./screens/Home";
import { Join } from "./screens/Join";
import { Teaser } from "./screens/Teaser";
import { Wishlist } from "./screens/Wishlist";

// Errors anywhere (window.onerror, unhandled rejections) go to report_error.
installGlobalErrorReporting();

// Hash routing (#/join) so GitHub Pages never 404s on refresh.
const router = createHashRouter([
  {
    element: <Root />,
    errorElement: <RouteError />,
    children: [
      { path: "/", element: <Home /> },
      { path: "/teaser", element: <Gate><Teaser /></Gate> },
      { path: "/join", element: <Gate><Join /></Gate> },
      { path: "/wishlist", element: <Gate login><Wishlist /></Gate> },
      { path: "/deal", element: <Gate login><DealSoon /></Gate> },
      { path: "/waiting", element: <Gate login><WaitingSoon /></Gate> },
      { path: "/box", element: <Gate login><BoxSoon /></Gate> },
      { path: "/admin", element: <Gate login><Admin /></Gate> },
      { path: "/faq", element: <Faq /> },
      { path: "/dev/mikkun", element: <MikkunLab /> },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <RouterProvider router={router} />
    </ErrorBoundary>
  </StrictMode>,
);
