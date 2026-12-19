import type { NookApiClient as WebClient } from "@/api/client";
import type { Appearance } from "@/art/appearance";
import type * as DTO from "./api";
import type { components, operations } from "./generated";

// Blob PUTs go directly to a scoped storage URL.
type NookApiClient = Omit<WebClient, "uploadWishMediaBlob">;
type Schema = components["schemas"];
type Assert<T extends true> = T;
type Same<A, B> = [A, B] extends [B, A] ? true : false;
type ResponseBody<T> = T extends { content: { "application/json": infer Body } } ? Body : void;
type Success<K extends keyof operations> = ResponseBody<
  operations[K]["responses"][Exclude<keyof operations[K]["responses"], "default">]
>;

export type MethodCoverage = Assert<Same<keyof NookApiClient, Exclude<keyof operations, "health">>>;
export type ResponseCompatibility = Assert<{
  [K in keyof NookApiClient]: Same<Awaited<ReturnType<NookApiClient[K]>>, Success<K>>
}[keyof NookApiClient]>;
export type ErrorCompatibility = Assert<Same<DTO.ApiErrorPayload, Schema["ApiErrorPayload"]>>;
export type AppearanceCompatibility = Assert<Same<Appearance, Schema["Appearance"]>>;
export type WishCompatibility = Assert<Same<DTO.SubmitWishRequest, Schema["SubmitWishRequest"]>>;
export type ExchangeCompatibility = Assert<Same<DTO.CreateExchangeRequest, Schema["CreateExchangeRequest"]>>;
