import type { CheckId, Decision, ExitReason, RiskCode, Style } from "./engine";
import type { Verdict } from "./review";
import type { ReasonCode, Regime } from "./signals";
import type { Block, Kind } from "./types";
import type { Phase } from "./world";

export type T = (uk: string, en: string, ru: string) => string;
type Words = [uk: string, en: string, ru: string];

const BLOCK: Record<Block, Words> = {
  issuer: ["Емітент може додруковувати або заморожувати токен", "The issuer can mint more or freeze tokens", "Эмитент может допечатывать или замораживать токен"],
  holders: ["Понад 60% належить найбільшим власникам", "Top holders own more than 60%", "Больше 60% принадлежит крупнейшим владельцам"],
  thin: ["Замало ліквідності, менше $100 тис", "Too little liquidity, under $100K", "Мало ликвидности, меньше $100 тыс"],
  inactive: ["Замало торгів за добу", "Too little trading in 24 hours", "Мало торгов за сутки"],
  flagged: ["Токен позначено як підозрілий", "The token is flagged as suspicious", "Токен помечен как подозрительный"],
};
const REASON: Record<ReasonCode, Words> = {
  sharp_fall: ["різке падіння за 4 години", "sharp fall over 4 hours", "резкое падение за 4 часа"],
  range_low: ["нижній край бокового руху", "lower edge of a sideways range", "нижний край бокового движения"],
  trend_up: ["тренд угору", "uptrend", "тренд вверх"], trend_down: ["тренд униз", "downtrend", "тренд вниз"], momentum_up: ["імпульс росте", "momentum rising", "импульс растёт"], breakout: ["пробій максимуму за 6 год", "breakout above the 6h high", "пробой максимума за 6 ч"],
  volume: ["об'єм вищий за звичний", "volume above usual", "объём выше обычного"], above_vwap: ["ціна вища за VWAP", "price above VWAP", "цена выше VWAP"], hot: ["перегрів за RSI", "overheated by RSI", "перегрев по RSI"], flat: ["виразного сигналу немає", "no clear signal", "явного сигнала нет"],
};
const CHECK: Record<CheckId, Words> = {
  confidence: ["Впевненість від 55%", "Confidence of 55% or more", "Уверенность от 55%"], fresh: ["Ціна свіжа", "Price is fresh", "Цена свежая"], token: ["Токен пройшов відбір", "Token passed screening", "Токен прошёл отбор"], stop: ["Stop-loss на відстані 0,5–15%", "Stop-loss 0.5–15% away", "Stop-loss на расстоянии 0,5–15%"],
  reward: ["Ціль щонайменше в 1,2 раза далі за стоп", "Target at least 1.2 times the stop", "Цель минимум в 1,2 раза дальше стопа"], size: ["Розмір у межах ліміту", "Size within the limit", "Размер в пределах лимита"], cash: ["Вистачає USDC", "Enough USDC", "Хватает USDC"], slots: ["Є місце для позиції", "A position slot is free", "Есть место для позиции"],
  held: ["Пари ще немає в портфелі", "Pair not already held", "Пары ещё нет в портфеле"], daily: ["Денний збиток у межах ліміту", "Daily limit not reached", "Дневной лимит не исчерпан"], slippage: ["Вплив на ціну в межах ліміту", "Price impact within the limit", "Влияние на цену в пределах лимита"],
  liquidity: ["Ліквідності достатньо", "Enough liquidity", "Ликвидности достаточно"], pause: ["Немає паузи після збитків", "No pause in force", "Паузы сейчас нет"], reentry: ["Минуло 3 год після попередньої угоди", "3 hours since the last trade", "Прошло 3 ч после предыдущей сделки"],
  openrisk: ["Разом відкритий ризик у межах ліміту", "Total open risk within the limit", "Общий открытый риск в пределах лимита"], edge: ["Ціль перекриває витрати щонайменше в 4 рази", "Target covers costs at least 4 times", "Цель покрывает расходы минимум в 4 раза"], regime: ["Стратегія відповідає режиму ринку", "Strategy fits the market regime", "Стратегия подходит режиму рынка"],
  kind: ["Небагато схожих токенів у портфелі", "Few similar tokens held", "Немного похожих токенов в портфеле"], pace: ["Денна кількість угод у межах ліміту", "Trades today within the limit", "Число сделок за день в пределах лимита"],
  cover: ["Ціль перекриває витрати", "Target covers the costs", "Цель покрывает расходы"], cooldown: ["Минуло 15 хв після попередньої угоди", "15 minutes since the last trade", "Прошло 15 мин после предыдущей сделки"],
  drawdown: ["Просадка за 2 дні менша за 4%", "Down less than 4% over 2 days", "Просадка за 2 дня меньше 4%"], loser: ["Пара не на відпочинку після збитків", "Pair is not resting", "Пара не на отдыхе"],
};
const FAIL: Record<CheckId, Words> = {
  confidence: ["впевненість нижча за 55%", "confidence is under 55%", "уверенность ниже 55%"], fresh: ["ціна застаріла", "the price is stale", "цена устарела"], token: ["токен не пройшов відбір", "the token failed screening", "токен не прошёл отбор"], stop: ["stop-loss надто близько або далеко", "the stop-loss is too near or too far", "stop-loss слишком близко или далеко"],
  reward: ["ціль заблизька для такого стопа", "the target is too near for this stop", "цель слишком близко для такого стопа"], size: ["розмір понад ліміт", "the size exceeds the limit", "размер больше лимита"], cash: ["бракує вільних USDC", "not enough free USDC", "не хватает свободных USDC"], slots: ["усі місця для позицій зайняті", "every position slot is taken", "все места для позиций заняты"],
  held: ["пара вже в портфелі", "the pair is already held", "пара уже в портфеле"], daily: ["вичерпано денний ліміт збитку", "the daily limit is used up", "дневной лимит исчерпан"], slippage: ["угода надто зсуне ціну", "the trade would move the price too much", "сделка слишком сдвинет цену"],
  liquidity: ["замало ліквідності", "too little liquidity", "мало ликвидности"], pause: ["пауза після серії збитків", "the bot is on a pause", "бот на паузе"], reentry: ["цю пару щойно закрито", "this pair was just closed", "эту пару только что закрыли"],
  openrisk: ["вичерпано ризик на всі відкриті угоди", "the risk for all open trades is used up", "исчерпан риск на все открытые сделки"], edge: ["очікуваний рух не окупить витрат із запасом", "the expected move does not cover costs with a margin", "ожидаемое движение не окупит расходы с запасом"], regime: ["ринок зараз не для цієї стратегії", "the market does not suit this strategy now", "рынок сейчас не для этой стратегии"],
  kind: ["забагато схожих токенів у портфелі", "too many similar tokens held", "слишком много похожих токенов в портфеле"], pace: ["вичерпано кількість угод на день", "today's number of trades is used up", "исчерпано число сделок на день"],
  cover: ["ціль не перекриє витрат", "the target does not cover the costs", "цель не покроет расходы"], cooldown: ["цю пару щойно закрито", "this pair was just closed", "эту пару только что закрыли"],
  drawdown: ["рахунок просів на 4% за 2 дні, нові угоди чекають", "the 2-day drawdown reached 4%, so new trades wait", "просадка за 2 дня достигла 4%, новые сделки ждут"], loser: ["пара втрачала кілька разів й відпочиває добу", "the pair rests for a day", "пара отдыхает сутки"],
};
const RISK: Record<RiskCode, Words> = {
  falling: ["ціна в падінні", "the price is falling", "цена падает"], late: ["рух уже розігрітий, вхід може бути запізнім", "the move is already hot, so the entry may be late", "движение уже разогрето, вход может быть запоздалым"], quiet: ["об'єм слабкий, рух може не втриматися", "volume is weak, so the move may not hold", "объём слабый, движение может не удержаться"],
  ceiling: ["поруч максимум за 6 год, від нього ціна може відскочити вниз", "the 6h high is close and may turn the price back", "рядом максимум за 6 ч, от него цена может отскочить вниз"], costly: ["вхід і вихід дорогі", "getting in and out is expensive", "вход и выход дорогие"], shallow: ["ліквідності небагато, стоп може спрацювати гірше", "liquidity is thin, so the stop may fill worse", "ликвидности немного, стоп может сработать хуже"],
  overrun: ["за добу вже понад +25%, можливий різкий відкат", "already up over 25% today, a sharp pullback is possible", "за сутки уже больше +25%, возможен резкий откат"], herd: ["мемкоїни часто падають усі разом", "memecoins often fall together", "мемкоины часто падают все вместе"], ordinary: ["сигнал може просто не справдитися", "the signal may simply fail", "сигнал может просто не сработать"],
};
const REGIME: Record<Regime, Words> = { up: ["тренд угору", "uptrend", "тренд вверх"], down: ["тренд униз", "downtrend", "тренд вниз"], range: ["рух убік", "sideways", "боковик"] };
const VERDICT: Record<Verdict, Words> = { won: ["Прибуткова", "Won", "Прибыльная"], market: ["Ринок", "Market", "Рынок"], costs: ["Витрати", "Costs", "Расходы"], early: ["Ранній вихід", "Early exit", "Ранний выход"], pick: ["Вибір бота", "The bot's choice", "Выбор бота"] };
const EXIT: Record<ExitReason, Words> = {
  stop: ["Stop-loss", "Stop-loss", "Stop-loss"], take: ["Take-profit", "Take-profit", "Take-profit"], trail: ["Trailing stop", "Trailing stop", "Trailing stop"], time: ["Вийшов час", "Time limit", "Вышло время"], cut: ["Не відскочила вчасно", "No rebound in time", "Не отскочила вовремя"], swap: ["Поступилась новому сигналу", "Made room for a new signal", "Уступила новому сигналу"], signal: ["Сигнал зламався", "Signal broke", "Сигнал сломался"],
  liquidity: ["Впала ліквідність", "Liquidity fell", "Упала ликвидность"], ai: ["Рішення AI", "AI decision", "Решение AI"], manual: ["Закрито вручну", "Closed by hand", "Закрыто вручную"], withdraw: ["Продано для виводу", "Sold to withdraw", "Продано для вывода"],
};
const KIND: Record<Kind, Words> = { major: ["Основні", "Majors", "Основные"], meme: ["Меми", "Memes", "Мемы"], defi: ["DeFi", "DeFi", "DeFi"], stock: ["Акції", "Stocks", "Акции"], other: ["Інші", "Other", "Другие"] };
const OUTCOME: Record<Decision["outcome"], Words> = { opened: ["Купив", "Bought", "Купил"], closed: ["Продав", "Sold", "Продал"], hold: ["Чекає", "Holds off", "Ждёт"], blocked: ["Відхилено ризиком", "Blocked by risk", "Отклонено риском"] };
const PHASE: Record<Phase, Words> = { off: ["Зупинено", "Stopped", "Остановлен"], wait: ["Пауза після збитків", "Paused", "Пауза"], scan: ["Сканує ринок", "Scanning the market", "Сканирует рынок"], think: ["Аналізує кандидатів", "Analysing candidates", "Анализирует кандидатов"], hold: ["Веде позиції", "Managing positions", "Ведёт позиции"] };

const say = <K extends string>(map: Record<K, Words>) => (t: T, k: K) => t(...(map[k] as Words));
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
  scan: { name: ["Сканер", "Scanner", "Сканер"], hint: ["Безперервно перевіряє монети одну за одною і торгує вашим розміром угоди, take-profit і stop-loss. На минулих роках не перевірявся.", "Checks coins one after another without a pause and trades with your position size, take-profit and stop-loss. It has not been tested on past years.", "Непрерывно проверяет монеты одну за другой и торгует вашим размером сделки, take-profit и stop-loss. На прошлых годах не проверялся."] },
  rebound: { name: ["Відскок", "Rebound", "Отскок"], hint: ["Купує ліквідні монети після різкого падіння і продає за добу. Найгіршу позицію закриває, коли є новий сигнал. Результати на сторінці «Перевірка».", "Buys liquid coins after a sharp fall and sells a day later. Closes the weakest position when a new signal comes. Its results are on the Backtest page.", "Покупает ликвидные монеты после резкого падения и продаёт через сутки. Самую слабую позицию закрывает, когда есть новый сигнал. Результаты есть на странице «Проверка»."] },
  careful: { name: ["Обережний тренд", "Careful trend", "Осторожный тренд"], hint: ["Купує сильний ріст. На минулих тижнях частіше програвав.", "Buys strong rises. Its results are on the Backtest page.", "Покупает сильный рост. Результаты есть на странице «Проверка»."] },
  bold: { name: ["Сміливий тренд", "Bold trend", "Смелый тренд"], hint: ["Угод найбільше. На минулих тижнях програв найбільше.", "Buys rises more often, with the most trades. Its results are on the Backtest page.", "Чаще покупает рост, сделок больше всего. Результаты есть на странице «Проверка»."] },
};
export const STYLES = ["scan", "rebound", "careful", "bold"] as const satisfies Style[];
