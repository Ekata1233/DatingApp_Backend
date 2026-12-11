import corsMiddleware from "./config/cors";
import { swaggerSpec } from "./config/swagger";
import express from "express";
import cors from "cors";
import os from "os";
import compression from "compression";
import fileUpload from "express-fileupload"; // ✅ correct import
import routes from "./routes";
// ✅ START BULLMQ WORKER
// import "./workers/match-score.worker";

const app = express();

// Middleware
// app.use(
//   cors({
//     origin: process.env.PRODUCTION_URL || process.env.TESTING_URL || "http://localhost:3000",
//     credentials: true
//   })
// );
app.use(corsMiddleware);
app.use(compression());
app.use(
  express.json({
    verify: (
      req: any,
      res,
      buf,
    ) => {
      if (
        req.originalUrl.includes(
          "/payments/webhook",
        )
      ) {
        req.rawBody =
          Buffer.from(buf);
      }
    },
  }),
);
app.use(express.urlencoded({ extended: true }));

// ==========================================
// GLOBAL FILE UPLOAD CONFIGURATION
// ==========================================

const globalFileUpload = fileUpload({
  useTempFiles: false,

  limits: {
    fileSize: 30 * 1024 * 1024,
  },
});

app.use((req, res, next) => {
  // Agreement submit uses its own Multer middleware
  if (
    req.method === "POST" &&
    req.path === "/api/event-partner/agreement/submit"
  ) {
    return next();
  }

  return globalFileUpload(req, res, next);
});

app.get("/api-docs", (req, res) => {
  res.send(`
  <!DOCTYPE html>
  <html>
  <head>
    <title>Dating App API Docs</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist/swagger-ui.css" />
  </head>

  <body>
    <div id="swagger-ui"></div>

    <script src="https://unpkg.com/swagger-ui-dist/swagger-ui-bundle.js"></script>
    <script src="https://unpkg.com/swagger-ui-dist/swagger-ui-standalone-preset.js"></script>

    <script>
      window.onload = function () {
        SwaggerUIBundle({
          spec: ${JSON.stringify(swaggerSpec)},
          dom_id: '#swagger-ui',
          presets: [
            SwaggerUIBundle.presets.apis,
            SwaggerUIStandalonePreset
          ],
          layout: "StandaloneLayout",

          operationsSorter: function (a, b) {
          const orderA =
            a.get("operation")?.get("x-sort-order") ??
            a.get("operation")?.toJS()?.["x-sort-order"] ??
            999;

          const orderB =
            b.get("operation")?.get("x-sort-order") ??
            b.get("operation")?.toJS()?.["x-sort-order"] ??
            999;

          return orderA - orderB;
        }
        });
      };
    </script>

  </body>
  </html>
  `);
});
app.use((req, res, next) => {
  console.log(`${req.method} ${req.url}`);
  next();
});

// Routes
app.use("/api", routes);

export default app;
