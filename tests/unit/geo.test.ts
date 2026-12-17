import { describe, expect, it } from "vitest";
import { decidePayment } from "@/lib/maison/payments/decide";
import {
  CONTINENT_BY_COUNTRY,
  firstPublicIp,
  gatewayForContinent,
  placeFromLookup,
  placeFromVisitor,
} from "@/lib/maison/payments/geo";

const card = { name: "A. Buyer", expiry: "12/30", cvc: "123" };

describe("connection and continent gateway", () => {
  it("skips private addresses and keeps the first public one", () => {
    expect(firstPublicIp(["10.1.2.3, 192.168.0.1, 8.8.8.8"])).toBe("8.8.8.8");
    expect(firstPublicIp(["127.0.0.1", "172.16.5.5", "100.64.1.1"])).toBeNull();
    expect(firstPublicIp(["::ffff:8.8.8.8"])).toBe("8.8.8.8");
    expect(firstPublicIp(["::1", "2001:4860:4860::8888"])).toBe("2001:4860:4860::8888");
    expect(firstPublicIp(["169.254.1.1", "1.1.1.1:443"])).toBe("1.1.1.1");
  });

  it("maps each continent to one gateway and does not confuse country codes", () => {
    expect(gatewayForContinent("EU").id).toBe("paypal");
    expect(gatewayForContinent("NA").id).toBe("amex");
    expect(gatewayForContinent("SA").id).toBe("visa");
    expect(gatewayForContinent("AS").id).toBe("apple_pay");
    expect(gatewayForContinent("AF").id).toBe("visa");
    expect(gatewayForContinent("OC").id).toBe("apple_pay");
    expect(CONTINENT_BY_COUNTRY.IR).toBe("AS");
    expect(CONTINENT_BY_COUNTRY.US).toBe("NA");
    expect(CONTINENT_BY_COUNTRY.BR).toBe("SA");
    expect(CONTINENT_BY_COUNTRY.ZA).toBe("AF");
    expect(CONTINENT_BY_COUNTRY.AU).toBe("OC");
    expect(CONTINENT_BY_COUNTRY.GB).toBe("EU");
    expect(CONTINENT_BY_COUNTRY.SA).toBe("AS");
    expect(CONTINENT_BY_COUNTRY.AF).toBe("AS");
    expect(CONTINENT_BY_COUNTRY.NA).toBe("AF");
    expect(CONTINENT_BY_COUNTRY.AS).toBe("OC");
  });

  it("reads a lookup without keeping the address", () => {
    const place = placeFromLookup({
      success: true,
      ip: "8.8.8.8",
      country_code: "us",
      country: "United States",
      continent_code: "NA",
      city: "San Jose",
      latitude: 37.3,
    });
    expect(place).toEqual({
      country: "US",
      countryName: "United States",
      city: "San Jose",
      continent: "NA",
      continentName: "North America",
      source: "ip",
    });
    expect(JSON.stringify(place)).not.toContain("8.8.8.8");
    expect(placeFromLookup({ success: false, country_code: "US", continent_code: "NA" })).toBeNull();
  });

  it("prefers the known continent of a country over a claimed one", () => {
    expect(placeFromVisitor({ countryCode: "IR", continentCode: "EU", city: "Tehran", countryName: "Iran" })).toMatchObject({
      continent: "AS",
      city: "Tehran",
      source: "visitor",
    });
    expect(placeFromVisitor({ countryCode: "ZZ", continentCode: "EU", city: "", countryName: "" })?.continent).toBe("EU");
  });

  it("lets the server gateway through where the country matrix would refuse it", () => {
    expect(
      decidePayment({
        method: "apple_pay",
        billingCountry: "IR",
        instrument: { walletCode: "TEST-OK" },
        gateway: "apple_pay",
      }),
    ).toMatchObject({ ok: true, status: "success" });
    expect(
      decidePayment({
        method: "apple_pay",
        billingCountry: "IR",
        instrument: { walletCode: "TEST-OK" },
      }).ok,
    ).toBe(false);
    expect(
      decidePayment({
        method: "card",
        billingCountry: "IR",
        instrument: { ...card, number: "4242424242424242" },
        gateway: "visa",
      }),
    ).toMatchObject({ ok: true, status: "success", brand: "visa" });
    expect(
      decidePayment({
        method: "card",
        billingCountry: "US",
        instrument: { ...card, number: "378282246310005", cvc: "1234" },
        gateway: "visa",
      }).ok,
    ).toBe(false);
    expect(
      decidePayment({
        method: "card",
        billingCountry: "IR",
        instrument: { name: "A. Buyer", number: "378282246310005", expiry: "12/30", cvc: "1234" },
        gateway: "amex",
      }),
    ).toMatchObject({ ok: true, status: "success", brand: "amex" });
    expect(
      decidePayment({
        method: "card",
        billingCountry: "US",
        instrument: { ...card, number: "4111111111111111" },
        gateway: "visa",
      }).ok,
    ).toBe(false);
    expect(
      decidePayment({
        method: "paypal",
        billingCountry: "US",
        instrument: { email: "buyer@sandbox.goharon.test" },
        gateway: "amex",
      }).ok,
    ).toBe(false);
    expect(
      decidePayment({
        method: "card",
        billingCountry: "IR",
        instrument: { ...card, number: "5555555555554444" },
        choice: "mastercard",
      }),
    ).toMatchObject({ ok: true, status: "success", brand: "mastercard" });
    expect(
      decidePayment({
        method: "ideal",
        billingCountry: "IR",
        instrument: { name: "A. Buyer", reference: "SANDBOX-FAIL" },
        choice: "ideal",
      }),
    ).toMatchObject({ ok: true, status: "failed" });
    expect(
      decidePayment({
        method: "card",
        billingCountry: "US",
        instrument: { ...card, number: "4242424242424242" },
        choice: "mastercard",
      }).ok,
    ).toBe(false);
  });
});
