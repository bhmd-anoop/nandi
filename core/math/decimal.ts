/**
 * NANDI Fixed-Point Decimal Math Engine
 *
 * Implements arbitrary exact fixed-point arithmetic using native BigInt.
 * Eliminates IEEE 754 floating-point inaccuracies (e.g. 0.1 + 0.2 != 0.3)
 * for financial ledgers, currency transactions, and inventory accounting.
 */

import { NandiDiagnosticError } from '../errors/diagnostic.js';

export type RoundingMode = 'half_even' | 'half_up' | 'floor' | 'ceil';

export class NandiDecimal {
  private static readonly DEFAULT_SCALE = 4;
  private readonly units: bigint;
  private readonly scale: number;

  private constructor(units: bigint, scale: number = NandiDecimal.DEFAULT_SCALE) {
    this.units = units;
    this.scale = scale;
  }

  /**
   * Constructs a NandiDecimal from string, number, bigint, or another NandiDecimal.
   * Strings are parsed directly without floating-point conversion.
   */
  public static from(val: string | number | bigint | NandiDecimal, scale: number = NandiDecimal.DEFAULT_SCALE): NandiDecimal {
    if (val instanceof NandiDecimal) {
      return val.rescale(scale);
    }

    if (typeof val === 'bigint') {
      const factor = 10n ** BigInt(scale);
      return new NandiDecimal(val * factor, scale);
    }

    const str = String(val).trim();
    if (!str || str === 'NaN' || str === 'null' || str === 'undefined') {
      return new NandiDecimal(0n, scale);
    }

    const isNegative = str.startsWith('-');
    const cleanStr = isNegative ? str.slice(1) : str.startsWith('+') ? str.slice(1) : str;

    const parts = cleanStr.split('.');
    const integerPart = parts[0] || '0';
    let fractionPart = parts[1] || '';

    if (fractionPart.length > scale) {
      // Truncate/round to scale
      const keep = fractionPart.slice(0, scale);
      const nextDigit = parseInt(fractionPart[scale], 10);
      let roundedUnits = BigInt(integerPart + keep);
      if (nextDigit >= 5) {
        roundedUnits += 1n;
      }
      return new NandiDecimal(isNegative ? -roundedUnits : roundedUnits, scale);
    }

    // Pad with zeroes up to target scale
    fractionPart = fractionPart.padEnd(scale, '0');
    const combinedStr = integerPart + fractionPart;
    const units = BigInt(combinedStr);

    return new NandiDecimal(isNegative ? -units : units, scale);
  }

  public static zero(scale: number = NandiDecimal.DEFAULT_SCALE): NandiDecimal {
    return new NandiDecimal(0n, scale);
  }

  public rescale(newScale: number): NandiDecimal {
    if (this.scale === newScale) return this;
    if (newScale > this.scale) {
      const factor = 10n ** BigInt(newScale - this.scale);
      return new NandiDecimal(this.units * factor, newScale);
    } else {
      const factor = 10n ** BigInt(this.scale - newScale);
      return new NandiDecimal(this.units / factor, newScale);
    }
  }

  public add(other: string | number | bigint | NandiDecimal): NandiDecimal {
    const o = NandiDecimal.from(other, this.scale);
    return new NandiDecimal(this.units + o.units, this.scale);
  }

  public sub(other: string | number | bigint | NandiDecimal): NandiDecimal {
    const o = NandiDecimal.from(other, this.scale);
    return new NandiDecimal(this.units - o.units, this.scale);
  }

  public mul(other: string | number | bigint | NandiDecimal): NandiDecimal {
    const o = NandiDecimal.from(other, this.scale);
    const factor = 10n ** BigInt(this.scale);
    // Multiply and round to scale
    const raw = this.units * o.units;
    const quotient = raw / factor;
    const remainder = raw % factor;

    let adjusted = quotient;
    const halfFactor = factor / 2n;
    if (remainder >= halfFactor) {
      adjusted += 1n;
    } else if (remainder <= -halfFactor) {
      adjusted -= 1n;
    }

    return new NandiDecimal(adjusted, this.scale);
  }

  public div(other: string | number | bigint | NandiDecimal, targetScale?: number): NandiDecimal {
    const target = targetScale !== undefined ? targetScale : this.scale;
    const o = NandiDecimal.from(other, target);
    if (o.units === 0n) {
      throw new NandiDiagnosticError({
        code: 'E_DIVISION_BY_ZERO',
        category: 'BUSINESS_RULE',
        message: 'Division by zero is not permitted in financial or quantity decimal arithmetic',
        entity: 'NandiDecimal',
        why: 'Divisor evaluated to zero.',
        suggestion: 'Ensure the denominator is non-zero before executing decimal division.'
      });
    }
    const factor = 10n ** BigInt(target);
    const scaledThis = this.rescale(target);
    const numerator = scaledThis.units * factor;
    const quotient = numerator / o.units;
    const remainder = (numerator % o.units) * 2n;

    let adjusted = quotient;
    if (o.units > 0n && remainder >= o.units) {
      adjusted += 1n;
    } else if (o.units < 0n && remainder <= o.units) {
      adjusted -= 1n;
    }

    return new NandiDecimal(adjusted, target);
  }

  public round(decimals: number = 2, mode: RoundingMode = 'half_even'): NandiDecimal {
    if (decimals >= this.scale) return this;
    const diff = this.scale - decimals;
    const factor = 10n ** BigInt(diff);
    const quotient = this.units / factor;
    const remainder = this.units % factor;

    let adjusted = quotient;
    const absRemainder = remainder < 0n ? -remainder : remainder;
    const half = factor / 2n;

    if (mode === 'half_up') {
      if (absRemainder >= half) {
        adjusted += this.units >= 0n ? 1n : -1n;
      }
    } else if (mode === 'half_even') {
      // Banker's rounding: round half to nearest even number
      if (absRemainder > half) {
        adjusted += this.units >= 0n ? 1n : -1n;
      } else if (absRemainder === half) {
        if (quotient % 2n !== 0n) {
          adjusted += this.units >= 0n ? 1n : -1n;
        }
      }
    } else if (mode === 'ceil') {
      if (this.units > 0n && remainder > 0n) adjusted += 1n;
    } else if (mode === 'floor') {
      if (this.units < 0n && remainder < 0n) adjusted -= 1n;
    }

    return new NandiDecimal(adjusted * factor, this.scale);
  }

  public eq(other: string | number | bigint | NandiDecimal): boolean {
    const o = NandiDecimal.from(other, this.scale);
    return this.units === o.units;
  }

  public lt(other: string | number | bigint | NandiDecimal): boolean {
    const o = NandiDecimal.from(other, this.scale);
    return this.units < o.units;
  }

  public lte(other: string | number | bigint | NandiDecimal): boolean {
    const o = NandiDecimal.from(other, this.scale);
    return this.units <= o.units;
  }

  public gt(other: string | number | bigint | NandiDecimal): boolean {
    const o = NandiDecimal.from(other, this.scale);
    return this.units > o.units;
  }

  public gte(other: string | number | bigint | NandiDecimal): boolean {
    const o = NandiDecimal.from(other, this.scale);
    return this.units >= o.units;
  }

  public isNegative(): boolean {
    return this.units < 0n;
  }

  public isPositive(): boolean {
    return this.units > 0n;
  }

  public abs(): NandiDecimal {
    return this.units < 0n ? new NandiDecimal(-this.units, this.scale) : this;
  }

  public isZero(): boolean {
    return this.units === 0n;
  }

  public toNumber(): number {
    return parseFloat(this.toString());
  }

  public toFixed(decimals: number = 2): string {
    const rounded = this.round(decimals);
    const str = rounded.toString();
    const parts = str.split('.');
    const integerPart = parts[0];
    const frac = (parts[1] || '').slice(0, decimals).padEnd(decimals, '0');
    return decimals > 0 ? `${integerPart}.${frac}` : integerPart;
  }

  public toString(): string {
    const factor = 10n ** BigInt(this.scale);
    const isNegative = this.units < 0n;
    const absUnits = isNegative ? -this.units : this.units;

    const integerPart = absUnits / factor;
    const remainder = absUnits % factor;

    let fracStr = remainder.toString().padStart(this.scale, '0');
    // Trim trailing zeroes
    fracStr = fracStr.replace(/0+$/, '');

    const prefix = isNegative ? '-' : '';
    return fracStr ? `${prefix}${integerPart}.${fracStr}` : `${prefix}${integerPart}`;
  }

  public toJSON(): string {
    return this.toString();
  }
}
