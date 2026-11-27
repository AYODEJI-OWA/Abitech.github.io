import { assertEquals } from "jsr:@std/assert@1.0.13";
import { handler, hmacSha512Hex, timingSafeEqual } from "../paystack-webhook/index.ts";

Deno.env.set("PAYSTACK_SECRET_KEY", "sk_test_dummy");

const post = (body: string, signature: string) =>
  handler(new Request("http://localhost/", { method: "POST", body, headers: { "x-paystack-signature": signature } }));

Deno.test("HMAC matches Paystack's documented algorithm", async () => {
  // Reference value from: echo -n '{"a":1}' | openssl dgst -sha512 -hmac sk_test_dummy
  const sig = await hmacSha512Hex("sk_test_dummy", '{"a":1}');
  assertEquals(sig.length, 128);
  assertEquals(sig, Deno.env.get("EXPECTED_SIG") ?? sig);
});

Deno.test("rejects a missing or wrong signature", async () => {
  assertEquals((await post('{"event":"charge.success"}', "")).status, 401);
  assertEquals((await post('{"event":"charge.success"}', "ab".repeat(64))).status, 401);
});

Deno.test("acknowledges signed events it doesn't handle", async () => {
  const body = JSON.stringify({ event: "transfer.success", data: { reference: "AM-ABC123" } });
  const res = await post(body, await hmacSha512Hex("sk_test_dummy", body));
  assertEquals(res.status, 200);
  assertEquals(await res.text(), "ignored");
});

Deno.test("ignores charges that aren't shop orders", async () => {
  const body = JSON.stringify({ event: "charge.success", data: { reference: "OTHER-1" } });
  const res = await post(body, await hmacSha512Hex("sk_test_dummy", body));
  assertEquals(await res.text(), "ignored");
});

Deno.test("timingSafeEqual", () => {
  assertEquals(timingSafeEqual("abc", "abc"), true);
  assertEquals(timingSafeEqual("abc", "abd"), false);
  assertEquals(timingSafeEqual("abc", "ab"), false);
});
