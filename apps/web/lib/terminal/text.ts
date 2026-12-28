import type { CheckId, Decision, ExitReason, RiskCode, Style } from "./engine";
import type { Verdict } from "./review";
import type { ReasonCode, Regime } from "./signals";
import type { Block, Kind } from "./types";
import type { Phase } from "./world";

export type T = (uk: string, en: string) => string;
type Words = [uk: string, en: string];

const BLOCK: Record<Block, Words> = {
  issuer: ["Емітент може додруковувати або заморожувати токен", "The issuer can mint more or freeze tokens"],
  holders: ["Понад 60% належить найбільшим власникам", "Top holders own more than 60%"],
  thin: ["Замало ліквідності, менше $100 тис", "Too little liquidity, under $100K"],
  inactive: ["Замало торгів за добу", "Too little trading in 24 hours"],
  flagged: ["Токен позначено як підозрілий", "The token is flagged as suspicious"],
};
const REASON: Record<ReasonCode, Words> = {
  sharp_fall: ["різке падіння за 4 години", "sharp fall over 4 hours"],
  range_low: ["нижній край бокового руху", "lower edge of a sideways range"],
  trend_up: ["тренд угору", "uptrend"], trend_down: ["тренд униз", "downtrend"], momentum_up: ["імпульс росте", "momentum rising"], breakout: ["пробій максимуму за 6 год", "breakout above the 6h high"],
  volume: ["об'єм вищий за звичний", "volume above usual"], above_vwap: ["ціна вища за VWAP", "price above VWAP"], hot: ["перегрів за RSI", "overheated by RSI"], flat: ["виразного сигналу немає", "no clear signal"],
};
const CHECK: Record<CheckId, Words> = {
  confidence: ["Впевненість від 55%", "Confidence of 55% or more"], fresh: ["Ціна свіжа", "Price is fresh"], token: ["Токен пройшов відбір", "Token passed screening"], stop: ["Stop-loss на відстані 0,5–15%", "Stop-loss 0.5–15% away"],
  reward: ["Ціль щонайменше в 1,2 раза далі за стоп", "Target at least 1.2 times the stop"], size: ["Розмір у межах ліміту", "Size within the limit"], cash: ["Вистачає USDC", "Enough USDC"], slots: ["Є місце для позиції", "A position slot is free"],
  held: ["Пари ще немає в портфелі", "Pair not already held"], daily: ["Денний збиток у межах ліміту", "Daily loss within the limit"], slippage: ["Вплив на ціну в межах ліміту", "Price impact within the limit"],
  liquidity: ["Ліквідності достатньо", "Enough liquidity"], pause: ["Немає паузи після збитків", "No pause after losses"], reentry: ["Минуло 3 год після попередньої угоди", "3 hours since the last trade"],
  openrisk: ["Разом відкритий ризик у межах ліміту", "Total open risk within the limit"], edge: ["Ціль перекриває витрати щонайменше в 4 рази", "Target covers costs at least 4 times"], regime: ["Стратегія відповідає режиму ринку", "Strategy fits the market regime"],
  kind: ["Небагато схожих токенів у портфелі", "Few similar tokens held"], pace: ["Денна кількість угод у межах ліміту", "Trades today within the limit"],
  drawdown: ["Просадка за 2 дні менша за 4%", "Down less than 4% over 2 days"], loser: ["Пара не на відпочинку після збитків", "Pair not resting after losses"],
};
const FAIL: Record<CheckId, Words> = {
  confidence: ["впевненість нижча за 55%", "confidence is under 55%"], fresh: ["ціна застаріла", "the price is stale"], token: ["токен не пройшов відбір", "the token failed screening"], stop: ["stop-loss надто близько або далеко", "the stop-loss is too near or too far"],
  reward: ["ціль заблизька для такого стопа", "the target is too near for this stop"], size: ["розмір понад ліміт", "the size exceeds the limit"], cash: ["бракує вільних USDC", "not enough free USDC"], slots: ["усі місця для позицій зайняті", "every position slot is taken"],
  held: ["пара вже в портфелі", "the pair is already held"], daily: ["вичерпано денний ліміт збитку", "the daily loss limit is used up"], slippage: ["угода надто зсуне ціну", "the trade would move the price too much"],
  liquidity: ["замало ліквідності", "too little liquidity"], pause: ["пауза після серії збитків", "paused after a losing streak"], reentry: ["цю пару щойно закрито", "this pair was just closed"],
  openrisk: ["вичерпано ризик на всі відкриті угоди", "the risk for all open trades is used up"], edge: ["очікуваний рух не окупить витрат із запасом", "the expected move does not cover costs with a margin"], regime: ["ринок зараз не для цієї стратегії", "the market does not suit this strategy now"],
  kind: ["забагато схожих токенів у портфелі", "too many similar tokens held"], pace: ["вичерпано кількість угод на день", "today's number of trades is used up"],
  drawdown: ["рахунок просів на 4% за 2 дні, нові угоди чекають", "the account is down 4% over 2 days, so new trades wait"], loser: ["пара втрачала кілька разів й відпочиває добу", "the pair keeps losing and rests for a day"],
};
const RISK: Record<RiskCode, Words> = {
  falling: ["ціна в падінні", "the price is falling"], late: ["рух уже розігрітий, вхід може бути запізнім", "the move is already hot, so the entry may be late"], quiet: ["об'єм слабкий, рух може не втриматися", "volume is weak, so the move may not hold"],
  ceiling: ["поруч максимум за 6 год, від нього ціна може відскочити вниз", "the 6h high is close and may turn the price back"], costly: ["вхід і вихід дорогі", "getting in and out is expensive"], shallow: ["ліквідності небагато, стоп може спрацювати гірше", "liquidity is thin, so the stop may fill worse"],
  overrun: ["за добу вже понад +25%, можливий різкий відкат", "already up over 25% today, a sharp pullback is possible"], herd: ["мемкоїни часто падають усі разом", "memecoins often fall together"], ordinary: ["сигнал може просто не справдитися", "the signal may simply fail"],
};
const REGIME: Record<Regime, Words> = { up: ["тренд угору", "uptrend"], down: ["тренд униз", "downtrend"], range: ["рух убік", "sideways"] };
const VERDICT: Record<Verdict, Words> = { won: ["Прибуткова", "Won"], market: ["Ринок", "Market"], costs: ["Витрати", "Costs"], early: ["Ранній вихід", "Early exit"], pick: ["Вибір бота", "The bot's choice"] };
const EXIT: Record<ExitReason, Words> = {
  stop: ["Stop-loss", "Stop-loss"], take: ["Take-profit", "Take-profit"], trail: ["Trailing stop", "Trailing stop"], time: ["Вийшов час", "Time limit"], cut: ["Не відскочила вчасно", "No rebound in time"], swap: ["Поступилась новому сигналу", "Made room for a new signal"], signal: ["Сигнал зламався", "Signal broke"],
  liquidity: ["Впала ліквідність", "Liquidity fell"], ai: ["Рішення AI", "AI decision"], manual: ["Закрито вручну", "Closed by hand"], withdraw: ["Продано для виводу", "Sold to withdraw"],
};
const KIND: Record<Kind, Words> = { major: ["Основні", "Majors"], meme: ["Меми", "Memes"], defi: ["DeFi", "DeFi"], stock: ["Акції", "Stocks"], other: ["Інші", "Other"] };
const OUTCOME: Record<Decision["outcome"], Words> = { opened: ["Купив", "Bought"], closed: ["Продав", "Sold"], hold: ["Чекає", "Holds off"], blocked: ["Відхилено ризиком", "Blocked by risk"] };
const PHASE: Record<Phase, Words> = { off: ["Зупинено", "Stopped"], wait: ["Пауза після збитків", "Paused after losses"], scan: ["Сканує ринок", "Scanning the market"], think: ["Аналізує кандидатів", "Analysing candidates"], hold: ["Веде позиції", "Managing positions"] };

const say = <K extends string>(map: Record<K, Words>) => (t: T, k: K) => t(map[k][0], map[k][1]);
export const blockText = say(BLOCK);
export const reasonText = say(REASON);
export const checkText = say(CHECK);
export const failText = say(FAIL);
export const riskText = say(RISK);
export const regimeText = say(REGIME);
export const verdictText = say(VERDICT);
export const exitText = say(EXIT);
export const kindText = say(KIND);
export const outcomeText = say(OUTCOME);
export const phaseText = say(PHASE);

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Claude's own words when it decided, otherwise the facts the rules used. */
export const whyText = (t: T, d: Pick<Decision, "why" | "codes">) => d.why || `${cap(d.codes.map((c) => reasonText(t, c)).join(", "))}.`;
/** The case against a purchase: Claude's own, or the figures that worry the rules. */
export const whyNotText = (t: T, d: Pick<Decision, "whyNot" | "against">) => d.whyNot || `${cap(d.against.map((c) => riskText(t, c)).join(", "))}.`;

export const STYLE: Record<Style, { name: Words; hint: Words }> = {
  rebound: { name: ["Відскок", "Rebound"], hint: ["Купує ліквідні монети після різкого падіння і продає за добу. Найгіршу позицію закриває, коли є новий сигнал.", "Buys liquid coins after a sharp fall and sells a day later. Closes the worst position when a new signal comes."] },
  careful: { name: ["Обережний тренд", "Careful trend"], hint: ["Купує сильний ріст. На минулих тижнях частіше програвав.", "Buys strong rises. Lost more often than not on past weeks."] },
  bold: { name: ["Сміливий тренд", "Bold trend"], hint: ["Угод найбільше. На минулих тижнях програв найбільше.", "The most trades. Lost the most on past weeks."] },
};
export const STYLES = ["rebound", "careful", "bold"] as const satisfies Style[];
