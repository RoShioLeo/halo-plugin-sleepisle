home => {
  if (window !== top || location.origin + location.pathname !== home) return null;
  const meal = document.querySelector('#mealResult');
  const title = meal?.querySelector('.meal-dish strong')?.textContent.trim();
  const total = Number(meal?.querySelector('.meal-dish > span')?.textContent.split('/')[0]);
  if (!title || !total) return null;
  const rows = Array.from(meal.querySelectorAll('.meal-items tbody tr'), row => {
    const image = row.cells[0]?.querySelector('.ingredient-name img');
    if (!image || row.cells.length !== 5) return null;
    const url = new URL(image.src);
    if (url.origin !== location.origin || !url.href.startsWith(home+'img/ingredient/')) return null;
    return {icon:url.pathname.split('/').pop(), name:image.alt, count:Number(row.cells[1].textContent)};
  });
  if (!rows.length || rows.some(r => !r || !Number.isInteger(r.count) || r.count <= 0) ||
      rows.reduce((sum,r) => sum+r.count,0) !== total) return null;
  return {title,total,rows};
}
