"use strict";
// import fs from "fs";
// import path from "path";
// import { swaggerSpec } from "../src/config/swagger";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// fs.writeFileSync(
//   path.join(__dirname, "../src/config/swagger.generated.json"),
//   JSON.stringify(swaggerSpec, null, 2)
// );
// console.log("swagger.generated.json written");
// import fs from "fs";
// import path from "path";
// import { options } from "../src/config/swagger";
// import swaggerJSDoc from "swagger-jsdoc";
// const spec = swaggerJSDoc(options) as { paths?: Record<string, unknown> };
// const outPath = path.join(process.cwd(), "src/config/swagger.json");
// fs.writeFileSync(outPath, JSON.stringify(spec, null, 2), "utf-8");
// const count = Object.keys(spec.paths || {}).length;
// console.log(`✅ swagger.json generated with ${count} paths`);
// if (count === 0) {
//   console.warn("⚠️  0 paths found — check that your glob matches your route files.");
// }
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const swagger_jsdoc_1 = __importDefault(require("swagger-jsdoc"));
const options = {
    definition: {
        openapi: "3.0.0",
        info: {
            title: "Staybea Backend API",
            version: "1.0.0",
            description: "Staybea Backend API Documentation",
        },
    },
    apis: [
        path_1.default.join(process.cwd(), "src/routes/**/*.ts"),
        path_1.default.join(process.cwd(), "src/controllers/**/*.ts"),
    ],
};
const spec = (0, swagger_jsdoc_1.default)(options);
const outPath = path_1.default.join(process.cwd(), "src/config/swagger.json");
fs_1.default.writeFileSync(outPath, JSON.stringify(spec, null, 2), "utf-8");
const count = Object.keys(spec.paths || {}).length;
console.log(`✅ swagger.json generated with ${count} paths`);
if (count === 0) {
    console.warn("⚠️  0 paths found — check that your glob matches your route files.");
}
