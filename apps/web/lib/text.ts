import type { Outcome, ReasonCode, Strategy, TxKind } from "./demo/engine";
import type { CheckId } from "./risk";

type T = (uk: string, en: string) => string;

export const reasonText = (t: T, r: ReasonCode): string =>
  ({
    trend_up: t("Висхідний тренд", "Uptrend"),
    trend_down: t("Тренд розвернувся вниз", "Trend turned down"),
    oversold: t("Токен перепроданий", "Token is oversold"),
    overbought: t("Токен перекуплений", "Token is overbought"),
    no_signal: t("Немає чіткого сигналу", "No clear signal"),
    keep: t("Позиція вже відкрита, причин продавати немає", "Position is open and there is no reason to sell"),
    stop_loss: t("Спрацював stop-loss", "Stop-loss triggered"),
    take_profit: t("Досягнуто цілі прибутку", "Profit target reached"),
    bad_output: t("Відповідь моделі зіпсована", "Malformed model output"),
  })[r];

export const outcomeText = (t: T, o: Outcome): string =>
  ({ executed: t("Виконано", "Executed"), hold: t("Без угоди", "Hold"), rejected: t("Заблоковано", "Blocked") })[o];

export const checkText = (t: T, c: CheckId): string =>
  ({
    schema: t("Формат відповіді", "Output format"),
    confidence: t("Впевненість моделі", "Model confidence"),
    token: t("Токен у білому списку", "Token on the allowlist"),
    size: t("Розмір угоди", "Trade size"),
    daily: t("Денний ліміт", "Daily limit"),
    slippage: t("Slippage", "Slippage"),
    oracle: t("Відхилення від ціни Pyth", "Distance from Pyth price"),
    expiry: t("Термін дозволу бота", "Bot permission expiry"),
    balance: t("Баланс сейфа", "Vault balance"),
  })[c];

export const strategyText = (t: T, s: Strategy) =>
  ({
    trend: { name: t("За трендом", "Trend"), about: t("Купує, коли коротка середня вища за довгу. Продає на розвороті.", "Buys when the short average is above the long one. Sells on reversal.") },
    reversion: { name: t("Повернення до середнього", "Mean reversion"), about: t("Купує після різкого падіння, продає після відскоку. Угоди рідкісні.", "Buys after a sharp drop, sells after a rebound. Trades are rare.") },
    careful: { name: t("Обережна", "Careful"), about: t("Торгує лише за сильного тренду й удвічі меншими сумами.", "Trades only in a strong trend, with half the size.") },
  })[s];

export const txText = (t: T, k: TxKind): string =>
  ({
    deposit: t("Поповнення", "Deposit"),
    withdraw: t("Вивід", "Withdrawal"),
    trade: t("Угода", "Trade"),
    limits: t("Зміна лімітів", "Limits changed"),
    start: t("Бота запущено", "Bot started"),
    stop: t("Бота зупинено", "Bot stopped"),
    close: t("Сейф закрито", "Vault closed"),
  })[k];
