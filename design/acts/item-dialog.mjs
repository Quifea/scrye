export default async (page) => {
  await page.getByTestId("nav-items").click();
  await page.getByTestId("new-item").click();
  await page.getByTestId("item-name").fill("İnternet faturası");
  await page.getByTestId("item-amount").fill("649,90");
  await page.getByRole("button", { name: "31", exact: true }).click();
  await page.getByRole("button", { name: "15", exact: true }).click();
};
