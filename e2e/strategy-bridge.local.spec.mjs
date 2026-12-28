import {test,expect} from "@playwright/test";
import {readdirSync} from "node:fs";
const source="C:/Users/Pablo/Projetos/PG-Estrategia-Remote-QA/public/estrategia/independentes";
const slugs=readdirSync(source,{withFileTypes:true}).filter(x=>x.isDirectory()).map(x=>x.name).sort();
for(const slug of slugs){
 test("PG Bot embutido responde pergunta offline em "+slug,async({page})=>{
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("./independentes/"+slug+"/");
  const bot=page.locator("#pg-bot");
  await expect(bot).toBeVisible();
  await bot.locator("summary").click();
  const form=bot.locator("form.pg-bot-ask");
  await expect(form).toBeVisible();
  await form.locator("input").fill("Posso jogar offline?");
  await form.getByRole("button",{name:"Perguntar"}).click();
  await expect(form.locator(".pg-bot-ask-status")).toContainText("offline");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(errors).toEqual([]);
 });
}