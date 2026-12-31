/* @refresh reload */

import { createRouter } from "@solidjs/router";
import { render } from "@solidjs/web";
import { lazy } from "solid-js";
import "./index.css";
import { MemberLayout } from "@/components/MemberLayout";
import { Redirect } from "@/components/Redirect";
import { Dashboard } from "@/pages/Dashboard";
import App from "./App.tsx";

const BulletinList = lazy(() => import("@/pages/BulletinList"));
const Bulletin = lazy(() => import("@/pages/Bulletin"));
const Settings = lazy(() => import("@/pages/Settings"));
const AdminLayout = lazy(() => import("@/components/AdminLayout"));
const Management = lazy(() => import("@/pages/Management"));
const BulletinTemplate = lazy(() => import("@/pages/BulletinTemplate"));
const NotFound = lazy(() => import("@/pages/NotFound"));

const AdminRedirect = () => <Redirect href="/admin/members" />;

const Router = createRouter({
  routes: [
    // Member section: TabBar layout
    {
      path: "/",
      component: MemberLayout,
      children: [
        { path: "/", component: Dashboard },
        { path: "/settings", component: Settings },
        { path: "/bulletin", component: BulletinList },
        { path: "/bulletin/:id", component: Bulletin },
        { path: "*", component: NotFound },
      ],
    },
    // Admin section: sidebar + pages all lazy-loaded
    {
      path: "/admin",
      component: AdminLayout,
      children: [
        { path: "/", component: AdminRedirect },
        { path: "/members", component: Management },
        { path: "/bulletin-template", component: BulletinTemplate },
      ],
    },
  ],
});

const root = document.getElementById("root");

if (root) {
  render(() => <Router>{(props) => <App {...props} />}</Router>, root);
}
