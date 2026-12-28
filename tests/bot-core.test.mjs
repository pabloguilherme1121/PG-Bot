import test from "node:test";
import assert from "node:assert/strict";
import { answerQuestion, getQuickActions, destinationFor, normalizeText } from "../bot-core.mjs";

test("normaliza acentos, maiúsculas, espaços e valores nulos", () => {
  assert.equal(normalizeText("  Próxima   MISSÃO "), "proxima missao");
  assert.equal(normalizeText(null), "");
  assert.equal(normalizeText(undefined), "");
});

test("Arcade contextualiza ajuda para todos os jogos conhecidos e genérico", () => {
  const games = [
    ["snake", /Snake/],
    ["2048", /2048/],
    ["xadrez", /Xadrez/],
    ["trem", /Trem Sem Freio/],
    ["fortalezas", /Fortalezas de Turnos/],
    ["reles", /Rede de Relés/],
    ["cidade", /Cidade em Miniatura/],
  ];
  for (const [game, pattern] of games) {
    const x = answerQuestion({ product: "arcade", game, question: "Como jogar?" });
    assert.equal(x.topic, "como-jogar");
    assert.match(x.answer, pattern);
  }
  const generic = answerQuestion({ product: "arcade", question: "Como jogar?" });
  assert.equal(generic.topic, "como-jogar");
  assert.match(generic.answer, /101 jogos/);

  const strat = answerQuestion({ product: "estrategia", question: "Como jogar?" });
  assert.equal(strat.topic, "como-jogar");
  assert.match(strat.answer, /150 missões/);
});

test("Estratégia classifica '150 jogos diferentes' em catalogo e desfaz equívoco", () => {
  const x = answerQuestion({ product: "estrategia", question: "São 150 jogos diferentes?" });
  assert.equal(x.topic, "catalogo");
  assert.match(x.answer, /150 missões distintas/i);
  assert.match(x.answer, /seis sistemas de regras/i);
  assert.match(x.answer, /não 150 motores/i);
});

test("não inventa estado de missão indisponível", () => {
  const x = answerQuestion({ product: "estrategia", question: "Qual o turno atual?" });
  assert.equal(x.topic, "estado-missao");
  assert.match(x.answer, /não tenho acesso|abra uma missão|não consigo ver/i);
  assert.doesNotMatch(x.answer, /Turno:\s*\d+/);
});

test("permite contexto fornecido, valida formato de turn/progress e sanitiza HTML em mission", () => {
  const ok = answerQuestion({
    product: "estrategia",
    question: "Qual a situação?",
    mission: "Conquista territorial: Aurora",
    turn: "3/12",
    progress: "2/5",
  });
  assert.equal(ok.topic, "estado-missao");
  assert.match(ok.answer, /Contexto informado: Conquista territorial: Aurora\./);
  assert.match(ok.answer, /Turno: 3\/12\./);
  assert.match(ok.answer, /Progresso: 2\/5\./);
  assert.match(ok.answer, /fornecidos no link, não consultados ao vivo/i);

  const invalidIndicators = answerQuestion({
    product: "estrategia",
    question: "Qual a situação?",
    mission: "Aurora",
    turn: "3/12 hack",
    progress: "abc",
  });
  assert.equal(invalidIndicators.topic, "estado-missao");
  assert.match(invalidIndicators.answer, /Turno não informado\./);
  assert.match(invalidIndicators.answer, /Progresso não informado\./);
  assert.doesNotMatch(invalidIndicators.answer, /hack|abc/);

  const xssMission = answerQuestion({
    product: "estrategia",
    question: "Qual a situação?",
    mission: "<img src=x onerror=alert(1)>Aurora",
    turn: "1/5",
  });
  assert.equal(xssMission.topic, "estado-missao");
  assert.doesNotMatch(xssMission.answer, /[<>]/);
  assert.match(xssMission.answer, /Aurora/);
});

test("recusa entradas acima de 240 chars mesmo com keyword válida e aceita exatamente 240", () => {
  const x = answerQuestion({ product: "arcade", question: "<img src=x onerror=alert(1)>" });
  assert.equal(x.topic, "fallback");
  assert.doesNotMatch(x.answer, /<img|<script/);

  const overLimit = "como jogar? " + "a".repeat(229);
  assert.equal(overLimit.length, 241);
  assert.equal(answerQuestion({ product: "arcade", question: overLimit }).topic, "fallback");

  const exactLimit = "como jogar? " + "a".repeat(228);
  assert.equal(exactLimit.length, 240);
  assert.equal(answerQuestion({ product: "arcade", question: exactLimit }).topic, "como-jogar");

  assert.equal(answerQuestion({ product: "arcade", question: "   ???  " }).topic, "fallback");
  assert.equal(answerQuestion({ product: "arcade", question: null }).topic, "fallback");
});

test("cobre todos os tópicos restantes e precedência de intenções", () => {
  const offline = answerQuestion({ product: "arcade", question: "Dá para jogar offline?" });
  assert.equal(offline.topic, "offline");
  assert.match(offline.answer, /offline/i);

  const progresso = answerQuestion({ product: "arcade", question: "Como salvo o progresso?" });
  assert.equal(progresso.topic, "progresso");
  assert.match(progresso.answer, /armazenamento do navegador/i);

  const acess = answerQuestion({ product: "arcade", question: "Quais recursos de acessibilidade?" });
  assert.equal(acess.topic, "acessibilidade");
  assert.match(acess.answer, /Tab e Enter/i);

  const reinicArcade = answerQuestion({ product: "arcade", question: "Como reiniciar?" });
  assert.equal(reinicArcade.topic, "reiniciar");
  assert.match(reinicArcade.answer, /Pausar\/Continuar/);

  const reinicStrat = answerQuestion({ product: "estrategia", question: "Como reiniciar?" });
  assert.equal(reinicStrat.topic, "reiniciar");
  assert.match(reinicStrat.answer, /Desfazer/);

  const ctrlGame = answerQuestion({ product: "arcade", game: "snake", question: "Quais são os controles?" });
  assert.equal(ctrlGame.topic, "controles");
  assert.match(ctrlGame.answer, /Controles de Snake:/);

  const ctrlArcade = answerQuestion({ product: "arcade", question: "Quais são os controles?" });
  assert.equal(ctrlArcade.topic, "controles");
  assert.match(ctrlArcade.answer, /Cada jogo do Arcade/);

  const ctrlStrat = answerQuestion({ product: "estrategia", question: "Quais são os controles?" });
  assert.equal(ctrlStrat.topic, "controles");
  assert.match(ctrlStrat.answer, /botões na arena/i);

  // Precedência: "progresso atual" deve ir para estado-missao, não progresso
  const prec = answerQuestion({ product: "estrategia", question: "Qual o progresso atual da minha partida?" });
  assert.equal(prec.topic, "estado-missao");
});

test("dica-missao cobre todas as seis famílias, formato combinado com ID e ID isolado", () => {
  const families = [
    ["Conquista territorial: Aurora", /Conquista territorial/],
    ["Rota crítica: Vale", /Rota crítica/],
    ["Comércio & recursos: Porto", /Comércio & recursos/],
    ["Defesa de fronteira: Muralha", /Defesa de fronteira/],
    ["Expedição tática: Deserto", /Expedição tática/],
    ["Plano da cidade: Metrópole", /Plano da cidade/],
    ["Conquista territorial: Aurora (est-001)", /Conquista territorial/],
    ["est-042 · Rota crítica: Vale", /Rota crítica/],
  ];
  for (const [mission, pattern] of families) {
    const res = answerQuestion({ product: "estrategia", mission, question: "Quero uma dica da missão" });
    assert.equal(res.topic, "dica-missao");
    assert.match(res.answer, /^Dica para /);
    assert.match(res.answer, pattern);
  }

  const onlyId = answerQuestion({ product: "estrategia", mission: "est-001", question: "Quero uma dica da missão" });
  assert.equal(onlyId.topic, "dica-missao");
  assert.match(onlyId.answer, /est-001/);
  assert.match(onlyId.answer, /sem o nome do sistema/i);

  const noMission = answerQuestion({ product: "estrategia", question: "Quero uma dica da missão" });
  assert.equal(noMission.topic, "dica-missao");
  assert.match(noMission.answer, /Selecione uma missão/i);
});

test("atalhos são distintos por produto, bem formados e todos resolvem tópicos reais", () => {
  const arcade = getQuickActions("arcade");
  const estrategia = getQuickActions("estrategia");
  assert.equal(arcade.length, 6);
  assert.equal(estrategia.length, 6);
  assert.notDeepEqual(arcade, estrategia);

  for (const [product, actions] of [["arcade", arcade], ["estrategia", estrategia]]) {
    for (const action of actions) {
      assert.equal(typeof action.label, "string");
      assert.ok(action.label.trim().length > 0);
      assert.equal(typeof action.question, "string");
      const res = answerQuestion({ product, question: action.question });
      assert.notEqual(res.topic, "fallback", `Atalho "${action.label}" caiu em fallback em ${product}`);
    }
  }
});

test("links aplicam allowlist estrita, limites 1..150, formato combinado e rejeitam prototype keys", () => {
  assert.equal(destinationFor("arcade"), "https://pabloguilherme1121.github.io/PG-Arcade/");
  assert.equal(destinationFor("arcade", "snake"), "https://pabloguilherme1121.github.io/PG-Arcade/#/jogar/snake");
  assert.equal(destinationFor("arcade", "javascript:alert(1)"), null);
  for (const protoKey of ["toString", "constructor", "__proto__", "valueOf"]) {
    assert.equal(destinationFor("arcade", protoKey), null, `Deveria rejeitar ${protoKey}`);
  }

  assert.equal(destinationFor("estrategia"), "https://pabloguilherme1121.github.io/PG-Estrategia/");
  assert.equal(destinationFor("estrategia", "est-001"), "https://pabloguilherme1121.github.io/PG-Estrategia/#est-001");
  assert.equal(destinationFor("estrategia", "est-150"), "https://pabloguilherme1121.github.io/PG-Estrategia/#est-150");
  assert.equal(
    destinationFor("estrategia", "Conquista territorial: Aurora (est-001)"),
    "https://pabloguilherme1121.github.io/PG-Estrategia/#est-001"
  );
  assert.equal(
    destinationFor("estrategia", "est-042 · Rota crítica: Vale"),
    "https://pabloguilherme1121.github.io/PG-Estrategia/#est-042"
  );
  for (const bad of ["est-000", "est-151", "est-999", "est-01", "est-0001", "javascript:est-001", "<img src=x> est-001"]) {
    assert.equal(destinationFor("estrategia", bad), null, `Deveria rejeitar ${bad}`);
  }
  assert.equal(destinationFor("outro", "snake"), null);
});
