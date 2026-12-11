export default async (page) => {
  await page.getByTestId("setup-nick").fill("Lilith");
  await page.getByTestId("setup-balance").fill("12.500,50");
};
