import esmock from 'esmock';
import { expect } from 'chai';

describe('calculateCost — server/lib/others.js (Unit Tests)', () => {
  let othersModule;
  let calculateCost;

  const ENV_KEYS = [
    'VIDEOSDK_CUSTOM_USD_RATE_PER_MIN_PER_PARTCPNT',
    'VIDEOSDK_CUSTOM_USD_TO_INR_RATE_DURING_TOP_UP',
    'OTHERS_COST_PER_MINUTE',
  ];

  const savedEnv = {};

  before(async () => {
    othersModule = await esmock.strict('../../../lib/others.js', {
      nodemailer: {
        default: {
          createTransport: () => ({ sendMail: async () => ({}) }),
        },
      },
      twilio: {
        default: () => ({ messages: { create: async () => ({ sid: 'MOCK_SID' }) } }),
      },
      '../../../model/db.js': {
        default: {},
      },
    });
    calculateCost = othersModule.calculateCost;
  });

  after(() => {
    esmock.purge(othersModule);
  });

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
    }
    process.env.VIDEOSDK_CUSTOM_USD_RATE_PER_MIN_PER_PARTCPNT = '0.0040 USD';
    process.env.VIDEOSDK_CUSTOM_USD_TO_INR_RATE_DURING_TOP_UP = '95.0000 INR';
    process.env.OTHERS_COST_PER_MINUTE = '0.10 INR';
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
  });

  describe('1. Valid cost calculations', () => {
    it('calculates total INR cost for 30 minutes with 2 participants, GST, others cost, and 1.025 transaction fee', () => {
      // ((2 * 30 * 0.004 * 95 * 1.18) + (0.10 * 30)) * 1.025 = 29.904 * 1.025 = 30.6516 -> 30.65
      const cost = calculateCost(30);
      expect(cost).to.be.a('number');
      expect(cost).to.equal(30.65);
    });

    it('calculates and rounds 60 minutes correctly to 2 decimal places', () => {
      // ((2 * 60 * 0.004 * 95 * 1.18) + (0.10 * 60)) * 1.025 = 59.808 * 1.025 = 61.3032 -> 61.3
      expect(calculateCost(60)).to.equal(61.3);
    });

    it('calculates 1 minute, 15 minutes, and 45 minutes accurately', () => {
      // 1 min: 0.9968 * 1.025 = 1.02172 -> 1.02
      expect(calculateCost(1)).to.equal(1.02);
      // 15 min: 14.952 * 1.025 = 15.3258 -> 15.33
      expect(calculateCost(15)).to.equal(15.33);
      // 45 min: 44.856 * 1.025 = 45.9774 -> 45.98
      expect(calculateCost(45)).to.equal(45.98);
    });

    it('accepts numeric string duration (matching DB String duration column)', () => {
      expect(calculateCost('30')).to.equal(30.65);
      expect(calculateCost('60')).to.equal(61.3);
    });

    it('supports fractional durations and 2-decimal rounding', () => {
      // 12.5 min: 12.46 * 1.025 = 12.7715 -> 12.77
      expect(calculateCost(12.5)).to.equal(12.77);
    });

    it('works when env vars have no currency suffix', () => {
      process.env.VIDEOSDK_CUSTOM_USD_RATE_PER_MIN_PER_PARTCPNT = '0.004';
      process.env.VIDEOSDK_CUSTOM_USD_TO_INR_RATE_DURING_TOP_UP = '95';
      process.env.OTHERS_COST_PER_MINUTE = '0.1';

      expect(calculateCost(30)).to.equal(30.65);
    });

    it('handles zero OTHERS_COST_PER_MINUTE cleanly', () => {
      process.env.OTHERS_COST_PER_MINUTE = '0 INR';
      // (2 * 30 * 0.004 * 95 * 1.18) * 1.025 = 26.904 * 1.025 = 27.5766 -> 27.58
      expect(calculateCost(30)).to.equal(27.58);
    });
  });

  describe('2. Invalid duration inputs', () => {
    for (const missingDuration of [0, NaN, null, undefined, '']) {
      it(`throws missing/falsy duration error for: ${String(missingDuration)}`, () => {
        expect(() => calculateCost(missingDuration)).to.throw(
          'Unable to calculate cost including platform charges'
        );
      });
    }

    for (const badDuration of [-10, '0', Infinity, -Infinity, 'abc']) {
      const label = typeof badDuration === 'string' ? JSON.stringify(badDuration) : String(badDuration);
      it(`throws invalid duration error for: ${label}`, () => {
        expect(() => calculateCost(badDuration)).to.throw(
          'Invalid call duration for cost calculation'
        );
      });
    }
  });

  describe('3. Missing or invalid environment variables', () => {
    it('throws error when VIDEOSDK_CUSTOM_USD_RATE_PER_MIN_PER_PARTCPNT is missing', () => {
      delete process.env.VIDEOSDK_CUSTOM_USD_RATE_PER_MIN_PER_PARTCPNT;
      expect(() => calculateCost(30)).to.throw('Call cost environment variables are missing or invalid.');
    });

    it('throws error when VIDEOSDK_CUSTOM_USD_TO_INR_RATE_DURING_TOP_UP is missing', () => {
      delete process.env.VIDEOSDK_CUSTOM_USD_TO_INR_RATE_DURING_TOP_UP;
      expect(() => calculateCost(30)).to.throw('Call cost environment variables are missing or invalid.');
    });

    it('throws error when OTHERS_COST_PER_MINUTE is missing', () => {
      delete process.env.OTHERS_COST_PER_MINUTE;
      expect(() => calculateCost(30)).to.throw('Call cost environment variables are missing or invalid.');
    });

    it('throws error when an env value does not start with a valid number', () => {
      process.env.VIDEOSDK_CUSTOM_USD_RATE_PER_MIN_PER_PARTCPNT = 'USD 0.0040';
      expect(() => calculateCost(30)).to.throw('Call cost environment variables are missing or invalid.');
    });
  });
});
