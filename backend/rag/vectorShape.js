function l2normalize(vector) {
  let sum = 0;
  for (const value of vector) sum += value * value;
  const magnitude = Math.sqrt(sum);
  if (!magnitude) return vector.slice();
  return vector.map((value) => value / magnitude);
}

function meanPoolMatrix(matrix) {
  if (!Array.isArray(matrix) || matrix.length === 0 || !Array.isArray(matrix[0])) return null;
  const width = matrix[0].length;
  if (!width || typeof matrix[0][0] !== 'number') return null;
  const acc = new Array(width).fill(0);
  for (const row of matrix) {
    if (!Array.isArray(row) || row.length !== width) return null;
    for (let i = 0; i < width; i += 1) acc[i] += Number(row[i]) || 0;
  }
  return l2normalize(acc.map((value) => value / matrix.length));
}

function asVector(value) {
  if (!value) return null;
  if (Array.isArray(value) && typeof value[0] === 'number') return l2normalize(value.map(Number));
  if (Array.isArray(value) && Array.isArray(value[0]) && typeof value[0][0] === 'number') {
    return meanPoolMatrix(value);
  }
  return null;
}

function vectorsFromTensor(output, count) {
  if (!output?.data || !output?.dims) return null;
  const dims = output.dims;
  const data = Array.from(output.data, Number);
  if (dims.length === 2 && dims[0] === count) {
    const width = dims[1];
    const vectors = [];
    for (let i = 0; i < count; i += 1) {
      vectors.push(l2normalize(data.slice(i * width, (i + 1) * width)));
    }
    return vectors;
  }
  if (dims.length === 1 && count === 1) return [l2normalize(data)];
  return null;
}

function vectorsFromFeatureOutput(output, count) {
  const fromTensor = vectorsFromTensor(output, count);
  if (fromTensor) return fromTensor;
  if (count === 1) {
    const single = asVector(output);
    return single ? [single] : null;
  }
  if (Array.isArray(output) && output.length === count) {
    const vectors = output.map((row) => asVector(row));
    if (vectors.some((vector) => !vector)) return null;
    return vectors;
  }
  return null;
}

module.exports = {
  l2normalize,
  vectorsFromFeatureOutput,
};
