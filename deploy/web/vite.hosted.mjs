// Copied next to the dashboard config in the release snapshot.
import dashboard from "./vite.config.js";

export default {
  ...dashboard,
  plugins: dashboard.plugins.map(plugin => {
    if (plugin.name !== "@mdx-js/rollup") return plugin;
    return {
      ...plugin,
      transform(source, id) {
        // Vite handles downloaded Markdown and raw source used by documentation search.
        if (!id.endsWith(".mdx")) return null;
        return plugin.transform.call(this, source, id);
      },
    };
  }),
};
