package com.medicore.core.controller;

import com.medicore.core.model.Product;
import com.medicore.core.repository.ProductRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

import java.util.Optional;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class ProductControllerTest {

    @Mock
    private ProductRepository productRepository;

    @Mock
    private RedisTemplate<String, Object> redisTemplate;

    @Mock
    private ValueOperations<String, Object> valueOperations;

    @InjectMocks
    private ProductController productController;

    private Product sampleProduct;

    @BeforeEach
    void setUp() {
        sampleProduct = new Product("f1", "Sample T-Shirt", "BrandX", 5, 29.99, "img.jpg");
    }

    @Test
    void getProduct_WhenCached_ShouldReturnCachedProduct() {
        // Arrange
        String productId = "f1";
        String cacheKey = "product:" + productId;
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
        when(valueOperations.get(cacheKey)).thenReturn(sampleProduct);

        // Act
        Product result = productController.getProduct(productId);

        // Assert
        assertEquals(sampleProduct.getTitle(), result.getTitle());
        verifyNoInteractions(productRepository); // Should not call DB
    }

    @Test
    void getProduct_WhenNotCached_ShouldFetchFromDbAndCache() {
        // Arrange
        String productId = "f1";
        String cacheKey = "product:" + productId;
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
        when(valueOperations.get(cacheKey)).thenReturn(null);
        when(productRepository.findById(productId)).thenReturn(Optional.of(sampleProduct));

        // Act
        Product result = productController.getProduct(productId);

        // Assert
        assertEquals(sampleProduct.getTitle(), result.getTitle());
        verify(productRepository).findById(productId);
        verify(valueOperations).set(eq(cacheKey), eq(sampleProduct), eq(60L), eq(TimeUnit.SECONDS));
    }

    @Test
    void getProduct_WhenNotFound_ShouldReturnNull() {
        // Arrange
        String productId = "f1";
        String cacheKey = "product:" + productId;
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
        when(valueOperations.get(cacheKey)).thenReturn(null);
        when(productRepository.findById(productId)).thenReturn(Optional.empty());

        // Act
        Product result = productController.getProduct(productId);

        // Assert
        assertNull(result);
        verify(productRepository).findById(productId);
        verify(valueOperations, never()).set(any(), any(), anyLong(), any());
    }
}
