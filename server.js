import "dotenv/config";
import express from "express";
import { auth } from "./src/auth.js";
import { m1 } from "./src/m1.js";
import { m2 } from "./src/m2.js";
import { readFileSync } from "node:fs";
import swaggerUi from "swagger-ui-express";
import YAML from "yaml";
if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is missing in .env");

const app = express();
app.use(express.json());
const spec = YAML.parse(readFileSync(new URL("./openapi.yaml", import.meta.url), "utf8"));
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(spec));
app.use("/auth", auth);
app.use("/patients", m1); // M1
app.use("/", m2); // M2

app.use((err, req, res, next) => {
  if (err.status && err.status < 500) return res.status(err.status).json({ error: "Bad request" });
  console.error(err);
  res.status(500).json({ error: "Server error" });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`HidabCare API on http://localhost:${port}`));
