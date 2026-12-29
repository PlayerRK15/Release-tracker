import { createRouter, createWebHashHistory } from "vue-router";
import CatalogView from "./views/CatalogView.vue";
import SoftwareView from "./views/SoftwareView.vue";
import SoftwareEditView from "./views/SoftwareEditView.vue";
import ReleaseEditView from "./views/ReleaseEditView.vue";
import SettingsView from "./views/SettingsView.vue";

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: "/", name: "catalog", component: CatalogView },
    { path: "/software/new", name: "software-new", component: SoftwareEditView },
    { path: "/software/:id", name: "software", component: SoftwareView },
    { path: "/software/:id/edit", name: "software-edit", component: SoftwareEditView },
    { path: "/software/:id/releases/new", name: "release-new", component: ReleaseEditView },
    { path: "/software/:id/releases/:rid/edit", name: "release-edit", component: ReleaseEditView },
    { path: "/settings", name: "settings", component: SettingsView },
  ],
});
